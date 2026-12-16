"""FastAPI backend for Planejamento Q1 2027."""
from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import re
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import db

app = FastAPI(title="VisãoBR")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# SSE broadcast
# ---------------------------------------------------------------------------
_subscribers: set[asyncio.Queue] = set()


def broadcast(event: str = "update") -> None:
    for q in list(_subscribers):
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            pass


@app.get("/api/stream")
async def stream(request: Request):
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    _subscribers.add(queue)

    async def gen():
        try:
            yield "event: hello\ndata: connected\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    ev = await asyncio.wait_for(queue.get(), timeout=15)
                    yield f"event: {ev}\ndata: {db.now_iso()}\n\n"
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            _subscribers.discard(queue)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _conn():
    return db.connect()


def _state(quarter: str | None = None):
    conn = _conn()
    try:
        return db.get_state(conn, quarter)
    finally:
        conn.close()


def _current_quarter(conn) -> str:
    row = conn.execute("SELECT value FROM settings WHERE key = 'quarter'").fetchone()
    return row["value"] if row else "Q1"


def _card_or_404(conn, card_id: int) -> dict[str, Any]:
    card = db.get_card(conn, card_id)
    if not card:
        raise HTTPException(404, "Card não encontrado")
    return card


def _clean_value(field: str, value: Any) -> Any:
    if field in ("impact", "urgency", "effort"):
        if value in (None, ""):
            return None
        try:
            v = int(value)
        except (TypeError, ValueError):
            raise HTTPException(422, f"{field} deve ser inteiro de 1 a 5")
        if v < 1 or v > 5:
            raise HTTPException(422, f"{field} deve estar entre 1 e 5")
        return v
    if field in ("noDependency", "noRisks", "noDecisionPending"):
        return 1 if value else 0
    if field == "jiraStories":
        return json.dumps(value or [], ensure_ascii=False)
    if field in ("pillar", "theme", "workType", "size", "month", "squad", "stage"):
        if value in ("", None):
            return None if field not in ("squad", "stage") else ("a_definir" if field == "squad" else "ideias")
        return value
    return value


def _update_card(conn, card_id: int, changes: dict[str, Any], actor: str | None,
                 activity_type: str = "editou", detail_prefix: str = "") -> dict[str, Any]:
    before = _card_or_404(conn, card_id)
    mat_before = before["maturity"]
    sets, params, diffs = [], [], []
    for field, raw in changes.items():
        col = db.FIELD_MAP.get(field)
        if not col or col in ("id", "trace_code", "created_at", "updated_at"):
            continue
        value = _clean_value(field, raw)
        old = before.get(field)
        if col in db.BOOL_FIELDS:
            old_cmp = 1 if old else 0
        elif col in db.JSON_FIELDS:
            old_cmp = json.dumps(old or [], ensure_ascii=False)
        else:
            old_cmp = old
        if old_cmp == value:
            continue
        sets.append(f"{col} = ?")
        params.append(value)
        diffs.append((field, old, value))
    if not sets:
        return before
    if activity_type == "editou" and before.get("aiImportedAt"):
        sets.append("ai_edited_after = 1")
    if activity_type == "desmembrou" and before.get("jiraBreakdownAiImportedAt"):
        sets.append("jira_breakdown_ai_edited_after = 1")
    sets.append("updated_at = ?")
    params.append(db.now_iso())
    params.append(card_id)
    conn.execute(f"UPDATE cards SET {', '.join(sets)} WHERE id = ?", params)
    after = db.get_card(conn, card_id)
    mat_after = after["maturity"]
    if diffs:
        parts = []
        for field, old, new in diffs:
            label = field
            old_s = "—" if old in (None, "", False) else str(old)
            new_s = "—" if new in (None, "", 0) else str(new)
            parts.append(f"{label}: {old_s} → {new_s}")
        detail = (detail_prefix + " " if detail_prefix else "") + "; ".join(parts)
        db.log_activity(conn, card_id, activity_type, actor, detail, mat_before, mat_after)
    conn.commit()
    return after


# ---------------------------------------------------------------------------
# State / cards
# ---------------------------------------------------------------------------
@app.get("/api/state")
def get_state(quarter: str | None = None):
    return _state(quarter)


class CardIn(BaseModel):
    title: str = ""
    problem: str = ""
    expectedResult: str = ""
    smallestDelivery: str = ""
    pillar: str | None = None
    theme: str | None = None
    workType: str | None = None
    size: str | None = None
    month: str | None = None
    impact: int | None = None
    urgency: int | None = None
    effort: int | None = None
    scoreJustification: str = ""
    squad: str = "a_definir"
    responsible: str = ""
    originAuthor: str = ""
    originalText: str = ""
    stage: str = "ideias"
    depWho: str = ""
    depWhat: str = ""
    depWhen: str = ""
    depPlanB: str = ""
    noDependency: bool = False
    risks: str = ""
    noRisks: bool = False
    decisionPending: str = ""
    noDecisionPending: bool = False
    openQuestions: str = ""
    notes: str = ""
    quarter: str | None = None
    actor: str | None = None


@app.post("/api/cards")
def create_card(payload: CardIn):
    conn = _conn()
    try:
        data = payload.model_dump()
        actor = data.pop("actor", None)
        if not data["title"].strip() and not data["problem"].strip():
            raise HTTPException(422, "Informe título ou problema")
        now = db.now_iso()
        quarter = data.pop("quarter", None) or _current_quarter(conn)
        trace = db.next_trace_code(conn, quarter)
        data["originalText"] = data["originalText"] or data["title"]
        data["importedAt"] = now
        data["originAuthor"] = data["originAuthor"] or (actor or "")
        cols, vals = [], []
        for field, value in data.items():
            col = db.FIELD_MAP.get(field)
            if not col:
                continue
            cols.append(col)
            vals.append(_clean_value(field, value))
        cols += ["trace_code", "score", "created_at", "updated_at", "status", "is_example", "quarter"]
        vals += [trace, db.compute_score(data.get("impact"), data.get("urgency"), data.get("effort")),
                 now, now, "active", 0, quarter]
        cur = conn.execute(
            f"INSERT INTO cards ({','.join(cols)}) VALUES ({','.join('?' for _ in cols)})", vals
        )
        card_id = cur.lastrowid
        card = db.get_card(conn, card_id)
        db.log_activity(conn, card_id, "criou", actor, f"{actor or 'Sem nome informado'} criou o card {trace} no painel.",
                        None, card["maturity"])
        conn.commit()
        broadcast()
        return card
    finally:
        conn.close()


@app.patch("/api/cards/{card_id}")
def patch_card(card_id: int, payload: dict[str, Any]):
    conn = _conn()
    try:
        actor = payload.pop("actor", None)
        card = _update_card(conn, card_id, payload, actor)
        broadcast()
        return card
    finally:
        conn.close()


class MoveIn(BaseModel):
    stage: str
    actor: str | None = None


@app.post("/api/cards/{card_id}/move")
def move_card(card_id: int, payload: MoveIn):
    if payload.stage not in db.STAGES:
        raise HTTPException(422, "Etapa inválida")
    conn = _conn()
    try:
        before = _card_or_404(conn, card_id)
        if before["stage"] == payload.stage:
            return before
        conn.execute("UPDATE cards SET stage = ?, updated_at = ? WHERE id = ?",
                     (payload.stage, db.now_iso(), card_id))
        after = db.get_card(conn, card_id)
        db.log_activity(conn, card_id, "moveu", payload.actor,
                        f"Moveu de {db.STAGE_LABELS[before['stage']]} para {db.STAGE_LABELS[payload.stage]}",
                        before["maturity"], after["maturity"])
        conn.commit()
        broadcast()
        warning = None
        if payload.stage == "pronto" and after["maturity"] < 4:
            warning = f"Card em Pronto pra Big Room com maturidade {after['maturity']}/4. Faltam {len(after['missing'])} item(ns) pra 4/4."
        return {"card": after, "warning": warning}
    finally:
        conn.close()


class ClaimIn(BaseModel):
    name: str


@app.post("/api/cards/{card_id}/claim")
def claim_card(card_id: int, payload: ClaimIn):
    name = (payload.name or "").strip()
    if not name:
        raise HTTPException(422, "Selecione seu nome em \"Tratando agora\" para pegar um card")
    conn = _conn()
    try:
        card = _card_or_404(conn, card_id)
        if card.get("claimedByName") and db.normalize_name(card["claimedByName"]) != db.normalize_name(name):
            raise HTTPException(409, f"Card já está em tratamento por {card['claimedByName']}")
        participant = db.ensure_participant(conn, name)
        conn.execute(
            "UPDATE cards SET claimed_by_id=?, claimed_by_name=?, claimed_at=?, claimed_maturity=?, updated_at=? WHERE id=?",
            (participant["id"], participant["name"], db.now_iso(), card["maturity"], db.now_iso(), card_id),
        )
        db.log_activity(conn, card_id, "pegou", participant["name"],
                        f"{participant['name']} pegou pra tratar", card["maturity"], card["maturity"])
        conn.commit()
        broadcast()
        return db.get_card(conn, card_id)
    finally:
        conn.close()


@app.post("/api/cards/{card_id}/release")
def release_card(card_id: int, payload: dict[str, Any] | None = None):
    actor = (payload or {}).get("actor")
    conn = _conn()
    try:
        card = _card_or_404(conn, card_id)
        holder = card.get("claimedByName")
        conn.execute(
            "UPDATE cards SET claimed_by_id=NULL, claimed_by_name=NULL, claimed_at=NULL, claimed_maturity=NULL, updated_at=? WHERE id=?",
            (db.now_iso(), card_id),
        )
        db.log_activity(conn, card_id, "liberou", actor or holder,
                        f"{actor or holder or 'Sem nome informado'} liberou o card" + (f" (estava com {holder})" if holder else ""),
                        card["maturity"], card["maturity"])
        conn.commit()
        broadcast()
        return db.get_card(conn, card_id)
    finally:
        conn.close()


class CompleteIn(BaseModel):
    actor: str | None = None
    reviewer: str | None = None
    moveTo: str | None = None


@app.post("/api/cards/{card_id}/complete")
def complete_card(card_id: int, payload: CompleteIn):
    conn = _conn()
    try:
        card = _card_or_404(conn, card_id)
        holder = card.get("claimedByName")
        actor = payload.actor or holder
        if not actor:
            raise HTTPException(422, "Informe quem está concluindo")
        reviewer = (payload.reviewer or "").strip() or None
        if reviewer and db.normalize_name(reviewer) == db.normalize_name(actor):
            raise HTTPException(422, "O revisor deve ser outra pessoa")
        reviewer_p = db.ensure_participant(conn, reviewer) if reviewer else None
        target = payload.moveTo or ("pronto" if card["maturity"] >= 4 else "refinando")
        if target not in db.STAGES:
            target = "refinando"
        conn.execute(
            """UPDATE cards SET claimed_by_id=NULL, claimed_by_name=NULL, claimed_at=NULL, claimed_maturity=NULL,
               reviewer_id=?, reviewer_name=?, last_treated_by=?, last_treated_at=?, stage=?, updated_at=? WHERE id=?""",
            (reviewer_p["id"] if reviewer_p else None, reviewer_p["name"] if reviewer_p else None,
             actor, db.now_iso(), target, db.now_iso(), card_id),
        )
        db.log_activity(conn, card_id, "concluiu", actor,
                        f"{actor} concluiu o tratamento (maturidade {card['maturity']}/4) e moveu para {db.STAGE_LABELS[target]}",
                        card["maturity"], card["maturity"])
        if reviewer_p:
            db.log_activity(conn, card_id, "revisor", actor,
                            f"Revisor em par: {reviewer_p['name']}", card["maturity"], card["maturity"])
        conn.commit()
        broadcast()
        return db.get_card(conn, card_id)
    finally:
        conn.close()


class ReviewerIn(BaseModel):
    reviewer: str | None = None
    actor: str | None = None


@app.post("/api/cards/{card_id}/reviewer")
def set_reviewer(card_id: int, payload: ReviewerIn):
    conn = _conn()
    try:
        card = _card_or_404(conn, card_id)
        reviewer = (payload.reviewer or "").strip() or None
        if reviewer and card.get("lastTreatedBy") and db.normalize_name(reviewer) == db.normalize_name(card["lastTreatedBy"]):
            raise HTTPException(422, "O revisor deve ser outra pessoa")
        p = db.ensure_participant(conn, reviewer) if reviewer else None
        conn.execute("UPDATE cards SET reviewer_id=?, reviewer_name=?, updated_at=? WHERE id=?",
                     (p["id"] if p else None, p["name"] if p else None, db.now_iso(), card_id))
        db.log_activity(conn, card_id, "revisor", payload.actor,
                        f"Revisor em par: {p['name']}" if p else "Revisor removido",
                        card["maturity"], card["maturity"])
        conn.commit()
        broadcast()
        return db.get_card(conn, card_id)
    finally:
        conn.close()


@app.delete("/api/cards/{card_id}")
def delete_card(card_id: int, actor: str | None = None):
    conn = _conn()
    try:
        card = _card_or_404(conn, card_id)
        if not card.get("isExample"):
            raise HTTPException(403, "Apenas cards de exemplo podem ser excluídos. Cards reais são preservados.")
        conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
        db.log_activity(conn, None, "excluiu", actor, f"Card de exemplo {card['traceCode']} excluído")
        conn.commit()
        broadcast()
        return {"ok": True}
    finally:
        conn.close()


@app.post("/api/examples/delete")
def delete_examples(actor: str | None = None):
    conn = _conn()
    try:
        rows = conn.execute("SELECT id, trace_code FROM cards WHERE is_example = 1").fetchall()
        for r in rows:
            conn.execute("DELETE FROM cards WHERE id = ?", (r["id"],))
        db.log_activity(conn, None, "excluiu", actor, f"{len(rows)} card(s) de exemplo excluído(s)")
        conn.commit()
        broadcast()
        return {"deleted": len(rows)}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Batch import
# ---------------------------------------------------------------------------
class ImportIn(BaseModel):
    text: str
    originAuthor: str = ""
    importedAt: str | None = None
    actor: str | None = None
    quarter: str | None = None


def parse_lines(text: str) -> list[tuple[str, str]]:
    out = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        # Accept "title — problem", "title | problem", "title ; problem", or TSV/CSV columns
        parts = re.split(r"\s+[—–-]\s+|\t|\s*\|\s*|\s*;\s*", line, maxsplit=1)
        title = parts[0].strip().strip('"')
        problem = parts[1].strip().strip('"') if len(parts) > 1 else ""
        if title:
            out.append((title, problem))
    return out


@app.post("/api/import")
def import_batch(payload: ImportIn):
    lines = parse_lines(payload.text)
    if not lines:
        raise HTTPException(422, "Nenhuma linha válida para importar")
    conn = _conn()
    try:
        now = payload.importedAt or db.now_iso()
        quarter = payload.quarter or _current_quarter(conn)
        created = []
        for title, problem in lines:
            trace = db.next_trace_code(conn, quarter)
            cur = conn.execute(
                """INSERT INTO cards (trace_code, title, problem, original_text, origin_author, imported_at,
                   stage, status, is_example, created_at, updated_at, squad, quarter)
                   VALUES (?, ?, ?, ?, ?, ?, 'ideias', 'active', 0, ?, ?, 'a_definir', ?)""",
                (trace, title, problem, f"{title} — {problem}" if problem else title,
                 payload.originAuthor or payload.actor or "", now, now, now, quarter),
            )
            card_id = cur.lastrowid
            card = db.get_card(conn, card_id)
            db.log_activity(conn, card_id, "importou", payload.actor or payload.originAuthor,
                            f"Importou {trace} (origem: {payload.originAuthor or 'não informada'})", None, card["maturity"])
            created.append(card)
        conn.commit()
        broadcast()
        return {"imported": len(created), "cards": created}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Duplicates / consolidation
# ---------------------------------------------------------------------------
@app.get("/api/duplicates")
def duplicates(threshold: float = Query(0.6, ge=0.1, le=1.0), quarter: str | None = None):
    conn = _conn()
    try:
        q = quarter or _current_quarter(conn)
        cards = [c for c in db.list_cards(conn, q) if c.get("status") != "consolidated"]
        groups: list[dict[str, Any]] = []
        used: set[int] = set()
        for i, a in enumerate(cards):
            if a["id"] in used:
                continue
            group = [a]
            for b in cards[i + 1:]:
                if b["id"] in used:
                    continue
                sim = max(
                    db.jaccard(a.get("title"), b.get("title")),
                    db.jaccard(f"{a.get('title')} {a.get('problem')}", f"{b.get('title')} {b.get('problem')}"),
                )
                if sim >= threshold:
                    group.append(b)
                    used.add(b["id"])
            if len(group) > 1:
                used.add(a["id"])
                pairs = []
                for x in group:
                    for y in group:
                        if x["id"] < y["id"]:
                            pairs.append(max(
                                db.jaccard(x.get("title"), y.get("title")),
                                db.jaccard(f"{x.get('title')} {x.get('problem')}", f"{y.get('title')} {y.get('problem')}"),
                            ))
                groups.append({"cards": group, "similarity": round(max(pairs) * 100)})
        return {"groups": groups, "threshold": threshold}
    finally:
        conn.close()


class ConsolidateIn(BaseModel):
    primaryId: int
    duplicateIds: list[int]
    consolidatedTitle: str | None = None
    actor: str | None = None


@app.post("/api/consolidate")
def consolidate(payload: ConsolidateIn):
    conn = _conn()
    try:
        primary = _card_or_404(conn, payload.primaryId)
        if payload.consolidatedTitle:
            conn.execute("UPDATE cards SET title=?, updated_at=? WHERE id=?",
                         (payload.consolidatedTitle, db.now_iso(), primary["id"]))
        for dup_id in payload.duplicateIds:
            if dup_id == primary["id"]:
                continue
            dup = _card_or_404(conn, dup_id)
            conn.execute(
                "UPDATE cards SET status='consolidated', consolidated_into_id=?, consolidated_at=?, consolidated_by=?, updated_at=? WHERE id=?",
                (primary["id"], db.now_iso(), payload.actor, db.now_iso(), dup_id),
            )
            db.log_activity(conn, dup_id, "consolidou", payload.actor,
                            f"Consolidada em {primary['traceCode']} em {db.now_iso()} por {payload.actor or 'Sem nome informado'}",
                            dup["maturity"], dup["maturity"])
            db.log_activity(conn, primary["id"], "consolidou", payload.actor,
                            f"Juntou {dup['traceCode']} em {db.now_iso()} por {payload.actor or 'Sem nome informado'}",
                            primary["maturity"], primary["maturity"])
        conn.commit()
        broadcast()
        return {"ok": True}
    finally:
        conn.close()


@app.post("/api/consolidate/{card_id}/undo")
def undo_consolidate(card_id: int, payload: dict[str, Any] | None = None):
    actor = (payload or {}).get("actor")
    conn = _conn()
    try:
        card = _card_or_404(conn, card_id)
        if card.get("status") != "consolidated":
            raise HTTPException(422, "Card não está consolidado")
        conn.execute(
            "UPDATE cards SET status='active', consolidated_into_id=NULL, consolidated_at=NULL, consolidated_by=NULL, updated_at=? WHERE id=?",
            (db.now_iso(), card_id),
        )
        db.log_activity(conn, card_id, "desfez", actor,
                        f"Desfez consolidação de {card['traceCode']} por {actor or 'Sem nome informado'}",
                        card["maturity"], card["maturity"])
        conn.commit()
        broadcast()
        return db.get_card(conn, card_id)
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Votes
# ---------------------------------------------------------------------------
class VoteIn(BaseModel):
    participantName: str
    cardId: int
    roundId: int | None = None


@app.post("/api/votes")
def vote(payload: VoteIn):
    name = (payload.participantName or "").strip()
    if not name:
        raise HTTPException(422, "Informe seu nome para votar")
    conn = _conn()
    try:
        p = db.ensure_participant(conn, name)
        card = _card_or_404(conn, payload.cardId)
        existing = conn.execute("SELECT COUNT(*) FROM votes WHERE participant_id = ?", (p["id"],)).fetchone()[0]
        if existing >= 5:
            raise HTTPException(422, "Limite de 5 votos por pessoa atingido")
        dup = conn.execute("SELECT 1 FROM votes WHERE participant_id = ? AND card_id = ?",
                           (p["id"], payload.cardId)).fetchone()
        if dup:
            raise HTTPException(422, "Você já votou neste card")
        conn.execute("INSERT INTO votes (participant_id, card_id, round_id, created_at) VALUES (?, ?, ?, ?)",
                     (p["id"], payload.cardId, payload.roundId, db.now_iso()))
        db.log_activity(conn, payload.cardId, "votou", p["name"], f"{p['name']} votou neste card",
                        card["maturity"], card["maturity"], payload.roundId)
        conn.commit()
        broadcast()
        return {"ok": True, "votesUsed": existing + 1}
    finally:
        conn.close()


@app.delete("/api/votes/{vote_id}")
def unvote(vote_id: int):
    conn = _conn()
    try:
        conn.execute("DELETE FROM votes WHERE id = ?", (vote_id,))
        conn.commit()
        broadcast()
        return {"ok": True}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Rounds
# ---------------------------------------------------------------------------
class RoundIn(BaseModel):
    name: str
    targetMinutes: int = 25
    goalCardsOutOfLowMaturity: int = 5
    quarter: str | None = None


@app.post("/api/rounds")
def create_round(payload: RoundIn):
    conn = _conn()
    try:
        quarter = payload.quarter or _current_quarter(conn)
        cur = conn.execute(
            "INSERT INTO rounds (name, target_minutes, goal_cards_out_of_low_maturity, started_at, quarter) VALUES (?, ?, ?, ?, ?)",
            (payload.name, payload.targetMinutes, payload.goalCardsOutOfLowMaturity, db.now_iso(), quarter),
        )
        conn.commit()
        broadcast()
        return dict(conn.execute("SELECT * FROM rounds WHERE id = ?", (cur.lastrowid,)).fetchone())
    finally:
        conn.close()


@app.post("/api/rounds/{round_id}/finish")
def finish_round(round_id: int):
    conn = _conn()
    try:
        row = conn.execute("SELECT * FROM rounds WHERE id = ?", (round_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Rodada não encontrada")
        acts = conn.execute(
            "SELECT * FROM activity WHERE created_at >= ? AND type IN ('pegou','concluiu','refinou','editou')",
            (row["started_at"],),
        ).fetchall()
        treated = {a["card_id"] for a in acts if a["card_id"]}
        participants = sorted({a["participant_name"] for a in acts if a["participant_name"]})
        summary = {
            "treated": len(treated),
            "participants": participants,
            "events": len(acts),
        }
        conn.execute("UPDATE rounds SET finished_at=?, summary=? WHERE id=?",
                     (db.now_iso(), json.dumps(summary, ensure_ascii=False), round_id))
        conn.commit()
        broadcast()
        return dict(conn.execute("SELECT * FROM rounds WHERE id = ?", (round_id,)).fetchone())
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Settings / participants
# ---------------------------------------------------------------------------
@app.put("/api/settings")
def put_settings(payload: dict[str, Any]):
    conn = _conn()
    try:
        for k, v in payload.items():
            conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (k, str(v)))
        conn.commit()
        broadcast()
        return {"ok": True}
    finally:
        conn.close()


class ParticipantIn(BaseModel):
    name: str


@app.post("/api/participants")
def add_participant(payload: ParticipantIn):
    conn = _conn()
    try:
        p = db.ensure_participant(conn, payload.name)
        conn.commit()
        broadcast()
        return p
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# AI: prompts, apply JSON, optional live API
# ---------------------------------------------------------------------------
def _label(mapping: dict[str, str], value: str | None) -> str:
    if not value:
        return "(vazio)"
    return mapping.get(value, value)


def build_refine_prompt(card: dict[str, Any], quarter: str = "Q1", year: str = "2027") -> str:
    pillar_labels = {
        "centralidade": "Centralidade no cliente", "ai_first": "AI First",
        "aceleracao": "Aceleração do negócio", "eficiencia": "Eficiência operacional",
    }
    theme_labels = {
        "seguranca_compliance": "Segurança e compliance", "automacao": "Automação",
        "capacidade_performance": "Capacidade/performance", "lifecycle_hardware": "Lifecycle de hardware",
        "observabilidade": "Observabilidade", "processo_documentacao": "Processo/documentação",
    }
    work_labels = {
        "projeto": "Projeto", "melhoria": "Melhoria", "correcao_risco": "Correção de risco",
        "obrigacao_regulatoria": "Obrigação regulatória",
    }
    squad_labels = {"produtos": "Produtos", "servicos": "Serviços", "a_definir": "A definir"}
    month_labels = {m: f"{db.MONTH_LABELS[m]}/{card.get('year') or 2027}" for m in db.MONTHS}
    stage_labels = {
        "ideias": "Ideias/Problemas", "refinando": "Refinando", "pronto": "Pronto pra Big Room",
        "fazendo": "Fazendo", "validando": "Validando", "feito": "Feito",
    }
    maturity = card.get("maturity", 0)
    maturity_label = card.get("maturityLabel", "")
    refined_tag = " · refinado" if card.get("aiImportedAt") else ""
    dep = (
        "sem dependência"
        if card.get("noDependency")
        else f"de quem: {card.get('depWho') or '(vazio)'}; o quê: {card.get('depWhat') or '(vazio)'}; "
             f"pra quando: {card.get('depWhen') or '(vazio)'}; plano B: {card.get('depPlanB') or '(vazio)'}"
    )
    risks = "sem riscos conhecidos" if card.get("noRisks") else (card.get("risks") or "(vazio)")
    decision = "sem decisão pendente" if card.get("noDecisionPending") else (card.get("decisionPending") or "(vazio)")
    return f"""Você é meu copiloto de refinamento de backlog. Refine o card abaixo para o planejamento {quarter}/{year}.

CONTEXTO FIXO
- Time de bare-metal e virtualização, cerca de 10 pessoas, sem PO/PM.
- Planejamento do {quarter}/{year} ({', '.join(db.MONTH_LABELS[m] for m in db.QUARTERS.get(quarter, db.QUARTERS['Q1']))}); janeiro é mês curto (férias e volta de recesso) e 20–30% da capacidade vai para operação/incidente.
- Meta deste refinamento: deixar o card pronto pra Big Room (segunda quinzena de janeiro), onde o corte do Q1 é decidido. "Pronto pra Big Room" = elegível pra ser defendido no corte e desmembrado depois: problema definido, pilar+tema+tipo, resultado esperado mensurável, tamanho P/M/G, notas Impacto/Urgência/Esforço, menor entrega/escopo do Q1 definido, mês alvo, squad responsável definida, dependência tratada (ou "sem dependência") e riscos/decisão pendente explicitados (preenchidos ou marcados como nenhum/nenhuma).
- "Critérios de pronto" NÃO entra nesta fase: é coisa da história no Jira, depois da Big Room. Não exija nem invente critérios de pronto pra considerar o card pronto; no máximo sugira em "doneCriteria" como rascunho opcional pra fase Jira — pode deixar vazio sem prejuízo. História e subtasks também são o passo seguinte — não detalhe subtasks agora.
- Pilares da Diretoria (escolha exatamente 1): "centralidade" (Centralidade no cliente), "ai_first" (AI First), "aceleracao" (Aceleração do negócio), "eficiencia" (Eficiência operacional).
- Temas (escolha exatamente 1): "seguranca_compliance" (Segurança e compliance), "automacao" (Automação), "capacidade_performance" (Capacidade/performance), "lifecycle_hardware" (Lifecycle de hardware), "observabilidade" (Observabilidade), "processo_documentacao" (Processo/documentação).
- Tipos de trabalho (escolha exatamente 1): "projeto", "melhoria", "correcao_risco", "obrigacao_regulatoria".
- Tamanho: "P" (pequeno), "M" (médio) ou "G" (grande). Mês alvo: {', '.join(f'"{m}"' for m in db.QUARTERS.get(quarter, db.QUARTERS['Q1']))}.
- Priorização: Impacto, Urgência e Esforço de 1 a 5. Nota = Impacto × Urgência ÷ Esforço.
- Squad responsável: somos uma área de computing com 2 squads — "produtos" (Produtos) e "servicos" (Serviços); "a_definir" quando ainda não dá pra saber. A pessoa responsável por tocar ("responsible") definimos depois: não invente nome. Quem deu a ideia é a origem/autor, já registrada à parte — não é o responsável.
- Campos que aceitam mais de um valor (depWho, depWhat, depWhen, depPlanB, decisionPending, doneCriteria, risks, openQuestions): separe os valores por ponto e vírgula (;), ex.: "Time de rede; Compras; Janela de manutenção".

CARD ATUAL (coluna: {stage_labels.get(card.get('stage'), card.get('stage'))} · maturidade {maturity}/4 · {maturity_label}{refined_tag})
- Título: {card.get('title') or '(vazio)'}
- Problema: {card.get('problem') or '(vazio)'}
- Resultado esperado: {card.get('expectedResult') or '(vazio)'}
- Pilar: {_label(pillar_labels, card.get('pillar'))}
- Tema: {_label(theme_labels, card.get('theme'))}
- Tipo: {_label(work_labels, card.get('workType'))}
- Tamanho: {card.get('size') or '(vazio)'}
- Mês alvo: {_label(month_labels, card.get('month'))}
- Squad responsável: {_label(squad_labels, card.get('squad'))}
- Responsável por tocar: {card.get('responsible') or '(vazio)'} (definimos depois; pode ficar vazio)
- Origem/autor da ideia (quem deu a ideia): {card.get('originAuthor') or '(vazio)'}
- Pontuação: Impacto {card.get('impact') or '-'}, Urgência {card.get('urgency') or '-'}, Esforço {card.get('effort') or '-'}
- Menor entrega / escopo do Q1: {card.get('smallestDelivery') or '(vazio)'}
- Critérios de pronto (fase Jira, opcional agora): {card.get('doneCriteria') or '(vazio)'}
- Dependência: {dep}
- Decisão pendente: {decision}
- Riscos: {risks}
- Perguntas abertas: {card.get('openQuestions') or '(vazio)'}
- Observações: {card.get('notes') or '(vazio)'}

SUA TAREFA
Refine este card sem inventar fatos: não invente nomes de pessoas, sistemas, números nem prazos que eu não dei. Quando faltar dado, escreva "a confirmar" no campo e liste a dúvida em "openQuestions".
Sugira:
1. Título claro e problema em 1 frase (mantenha os atuais se já estiverem bons; se um dos dois estiver vazio, siga a ATENÇÃO acima).
2. Pilar, tema e tipo (valores exatos das listas acima).
3. Resultado esperado mensurável (com número quando der; senão, como medir).
4. Menor entrega / escopo do Q1 ("smallestDelivery"): o menor recorte que já entrega valor no trimestre e depois pode ser desmembrado em história/subtasks no Jira.
5. Tamanho P/M/G e mês alvo jan/fev/mar (janeiro só se couber num mês curto).
6. Impacto, Urgência e Esforço (1–5) com justificativa curta em "scoreJustification".
7. Dependências: de quem, o quê, pra quando e plano B — vários valores separados por ponto e vírgula (;) em cada campo dep*. Se não houver dependência, use "noDependency": true e deixe os campos dep* vazios.
8. Riscos ("risks") e decisões pendentes ("decisionPending", quem decide cada uma) — itens separados por ponto e vírgula (;). Eles precisam estar explicitados: se não houver risco conhecido, use "noRisks": true; se não houver decisão pendente, use "noDecisionPending": true. Critérios de pronto ("doneCriteria") são fase Jira: opcional, pode deixar vazio — não é requisito pra Big Room.
9. Perguntas abertas pro time ("openQuestions", itens separados por ponto e vírgula (;)).
10. Squad responsável ("squad"): "produtos", "servicos" ou "a_definir" se não der pra inferir do card — não chute. Não invente responsável por tocar: mantenha o atual ou deixe "responsible" vazio (definimos depois).

FORMATO DA RESPOSTA — MUITO IMPORTANTE
Responda SOMENTE com um JSON válido, sem nenhum texto antes ou depois, para eu salvar como arquivo .json e importar no sistema. Se a sua interface permitir gerar arquivo, gere um arquivo .json com esse conteúdo; senão, devolva só o bloco de código JSON copiável.
Use exatamente estes campos e valores:
{{
  "title": "string",
  "problem": "string",
  "expectedResult": "string",
  "pillar": "centralidade" | "ai_first" | "aceleracao" | "eficiencia",
  "theme": "seguranca_compliance" | "automacao" | "capacidade_performance" | "lifecycle_hardware" | "observabilidade" | "processo_documentacao",
  "workType": "projeto" | "melhoria" | "correcao_risco" | "obrigacao_regulatoria",
  "size": "P" | "M" | "G",
  "month": { ' | '.join(f'"{m}"' for m in db.QUARTERS.get(quarter, db.QUARTERS['Q1'])) },
  "squad": "produtos" | "servicos" | "a_definir",
  "responsible": "string (vazio — definimos depois; não invente nome)",
  "impact": 1,
  "urgency": 1,
  "effort": 1,
  "scoreJustification": "string curta",
  "smallestDelivery": "string",
  "doneCriteria": "string opcional (fase Jira — pode vir vazio); itens separados por ponto e vírgula",
  "noDependency": false,
  "noRisks": false,
  "noDecisionPending": false,
  "depWho": "string; vários valores separados por ponto e vírgula",
  "depWhat": "string; vários valores separados por ponto e vírgula",
  "depWhen": "string; vários valores separados por ponto e vírgula",
  "depPlanB": "string; vários valores separados por ponto e vírgula",
  "decisionPending": "string; várias decisões separadas por ponto e vírgula",
  "risks": "string; vários riscos separados por ponto e vírgula",
  "openQuestions": "string; itens separados por ponto e vírgula",
  "notes": "string"
}}"""


def build_jira_prompt(card: dict[str, Any], quarter: str = "Q1", year: str = "2027") -> str:
    pillar_labels = {
        "centralidade": "Centralidade no cliente", "ai_first": "AI First",
        "aceleracao": "Aceleração do negócio", "eficiencia": "Eficiência operacional",
    }
    theme_labels = {
        "seguranca_compliance": "Segurança e compliance", "automacao": "Automação",
        "capacidade_performance": "Capacidade/performance", "lifecycle_hardware": "Lifecycle de hardware",
        "observabilidade": "Observabilidade", "processo_documentacao": "Processo/documentação",
    }
    work_labels = {
        "projeto": "Projeto", "melhoria": "Melhoria", "correcao_risco": "Correção de risco",
        "obrigacao_regulatoria": "Obrigação regulatória",
    }
    squad_labels = {"produtos": "Produtos", "servicos": "Serviços", "a_definir": "A definir"}
    month_labels = {m: f"{db.MONTH_LABELS[m]}/{year}" for m in db.MONTHS}
    maturity = card.get("maturity", 0)
    return f"""Você é meu copiloto de desmembramento de backlog para o Jira. Desmembre o card abaixo em Épico + Histórias + Subtasks para o planejamento {quarter}/{year}.

CONTEXTO FIXO
- Time de bare-metal e virtualização, cerca de 10 pessoas, 2 squads (Produtos e Serviços), sem PO/PM.
- Planejamento do {quarter}/{year} ({', '.join(db.MONTH_LABELS[m] for m in db.QUARTERS.get(quarter, db.QUARTERS['Q1']))}); janeiro é mês curto (férias e volta de recesso) e 20–30% da capacidade vai para operação/incidente.
- Este é o passo DEPOIS da Big Room: o card já foi refinado e aprovado no corte. Agora viram épico, histórias e subtasks no Jira.
- Critérios de pronto/aceite moram aqui (fase Jira), não na maturidade do card.
- Não invente fatos: não invente nomes de pessoas, sistemas, números nem prazos que eu não dei. Quando faltar dado, escreva "a confirmar" e liste a dúvida em "openQuestions".
- Histórias no formato "Como [quem], quero [o quê], para [resultado]" (ou livre quando não fizer sentido).
- Critérios de aceite e critérios de pronto: itens separados por ponto e vírgula (;).
- Subtasks: título curto e objetivo; responsável opcional (não invente nome de pessoa).
- Estimativa: pontos ou P/M/G; sprint alvo: texto curto (ex.: "Sprint 1", "a confirmar").
- Chaves/links do Jira (jiraKey/jiraUrl) são opcionais e podem ficar vazios — serão preenchidos depois de criar no Jira.

CARD ATUAL (coluna: {card.get('stage')} · maturidade {maturity}/4 · {card.get('maturityLabel', '')})
- ID: {card.get('traceCode')}
- Título: {card.get('title') or '(vazio)'}
- Problema: {card.get('problem') or '(vazio)'}
- Resultado esperado: {card.get('expectedResult') or '(vazio)'}
- Menor entrega / escopo do {quarter}: {card.get('smallestDelivery') or '(vazio)'}
- Pilar: {_label(pillar_labels, card.get('pillar'))}
- Tema: {_label(theme_labels, card.get('theme'))}
- Tipo: {_label(work_labels, card.get('workType'))}
- Tamanho: {card.get('size') or '(vazio)'}
- Mês alvo: {_label(month_labels, card.get('month'))}
- Squad responsável: {_label(squad_labels, card.get('squad'))}
- Responsável por tocar: {card.get('responsible') or '(vazio)'}
- Origem/autor da ideia: {card.get('originAuthor') or '(vazio)'}
- Pontuação: Impacto {card.get('impact') or '-'}, Urgência {card.get('urgency') or '-'}, Esforço {card.get('effort') or '-'}
- Dependência: de quem: {card.get('depWho') or '(vazio)'}; o quê: {card.get('depWhat') or '(vazio)'}; pra quando: {card.get('depWhen') or '(vazio)'}; plano B: {card.get('depPlanB') or '(vazio)'}
- Riscos: {card.get('risks') or '(vazio)'}
- Decisão pendente: {card.get('decisionPending') or '(vazio)'}
- Critérios de pronto (rascunho, se houver): {card.get('doneCriteria') or '(vazio)'}
- Perguntas abertas: {card.get('openQuestions') or '(vazio)'}
- Observações: {card.get('notes') or '(vazio)'}

SUA TAREFA
Proponha:
1. Épico: título claro e objetivo/descrição (2–4 frases) ligado ao pilar.
2. Histórias: 2 a 6 histórias que juntas entregam a menor entrega/escopo do {quarter}; cada uma com título, critérios de aceite (;), estimativa, sprint alvo e subtasks.
3. Subtasks por história: 1 a 4 subtasks curtas e acionáveis.
4. Critérios de pronto do épico (;).
5. Perguntas abertas (;).

FORMATO DA RESPOSTA — MUITO IMPORTANTE
Responda SOMENTE com um JSON válido, sem nenhum texto antes ou depois, para eu salvar como arquivo .json e importar no sistema. Se a sua interface permitir gerar arquivo, gere um arquivo .json com esse conteúdo; senão, devolva só o bloco de código JSON copiável.
Use exatamente estes campos e valores:
{{
  "epic": {{
    "title": "string",
    "description": "string",
    "jiraKey": "string (opcional, pode ficar vazio)",
    "jiraUrl": "string (opcional, pode ficar vazio)"
  }},
  "stories": [
    {{
      "title": "Como..., quero..., para...",
      "acceptanceCriteria": "string; itens separados por ponto e vírgula",
      "estimate": "string",
      "sprint": "string",
      "jiraKey": "string (opcional)",
      "jiraUrl": "string (opcional)",
      "subtasks": [
        {{ "title": "string", "responsible": "string (opcional)", "jiraKey": "string (opcional)", "jiraUrl": "string (opcional)" }}
      ]
    }}
  ],
  "doneCriteria": "string; itens separados por ponto e vírgula",
  "openQuestions": "string; itens separados por ponto e vírgula"
}}"""


@app.get("/api/cards/{card_id}/prompt/{kind}")
def get_prompt(card_id: int, kind: str):
    conn = _conn()
    try:
        card = _card_or_404(conn, card_id)
        settings = {r["key"]: r["value"] for r in conn.execute("SELECT * FROM settings").fetchall()}
        if kind == "refine":
            return {"prompt": build_refine_prompt(card, settings.get("quarter", "Q1"), settings.get("year", "2027"))}
        if kind == "jira":
            return {"prompt": build_jira_prompt(card, settings.get("quarter", "Q1"), settings.get("year", "2027"))}
        raise HTTPException(404, "Prompt desconhecido")
    finally:
        conn.close()


REFINE_FIELDS = [
    "title", "problem", "expectedResult", "smallestDelivery", "pillar", "theme",
    "workType", "size", "month", "squad", "responsible", "impact", "urgency", "effort",
    "scoreJustification", "doneCriteria", "depWho", "depWhat", "depWhen", "depPlanB",
    "noDependency", "risks", "noRisks", "decisionPending", "noDecisionPending",
    "openQuestions", "notes",
]


def validate_refine(data: dict[str, Any]) -> list[str]:
    errors = []
    if not isinstance(data, dict):
        return ["JSON deve ser um objeto"]
    for k in ("impact", "urgency", "effort"):
        if k in data and data[k] is not None:
            if not isinstance(data[k], int) or not (1 <= data[k] <= 5):
                errors.append(f"{k} deve ser inteiro de 1 a 5 (recebido: {data[k]})")
    enums = {
        "pillar": db.PILLARS, "theme": db.THEMES, "workType": db.WORK_TYPES,
        "size": db.SIZES, "month": db.MONTHS, "squad": db.SQUADS,
    }
    for k, allowed in enums.items():
        if k in data and data[k] not in (None, "") and data[k] not in allowed:
            errors.append(f"{k} inválido: {data[k]}")
    return errors


class ApplyRefineIn(BaseModel):
    data: dict[str, Any]
    fields: list[str] | None = None
    actor: str | None = None


@app.post("/api/cards/{card_id}/ai/refine")
def apply_refine(card_id: int, payload: ApplyRefineIn):
    errors = validate_refine(payload.data)
    if errors:
        raise HTTPException(422, "; ".join(errors))
    conn = _conn()
    try:
        before = _card_or_404(conn, card_id)
        fields = payload.fields or [f for f in REFINE_FIELDS if f in payload.data]
        changes = {f: payload.data[f] for f in fields if f in payload.data}
        after = _update_card(conn, card_id, changes, payload.actor, "refinou",
                             f"{payload.actor or 'Sem nome informado'} refinou com IA (importação aceita no antes × depois) — ganhou o selo ✦ Refinado com IA. Campos aceitos ({len(changes)}):")
        conn.execute(
            "UPDATE cards SET ai_imported_at=?, ai_edited_after=0, last_refined_by=?, last_refined_at=?, updated_at=? WHERE id=?",
            (db.now_iso(), payload.actor, db.now_iso(), db.now_iso(), card_id),
        )
        conn.commit()
        broadcast()
        return db.get_card(conn, card_id)
    finally:
        conn.close()


class ApplyJiraIn(BaseModel):
    data: dict[str, Any]
    blocks: list[str] | None = None
    actor: str | None = None


@app.post("/api/cards/{card_id}/ai/jira")
def apply_jira(card_id: int, payload: ApplyJiraIn):
    data = payload.data or {}
    if not isinstance(data, dict):
        raise HTTPException(422, "JSON inválido")
    conn = _conn()
    try:
        card = _card_or_404(conn, card_id)
        blocks = payload.blocks or ["epic", "stories", "doneCriteria", "openQuestions"]
        epic = data.get("epic") or {}
        stories = data.get("stories") or []
        sets, params, accepted = [], [], []
        if "epic" in blocks:
            sets += ["jira_epic_title = ?", "jira_epic_description = ?"]
            params += [epic.get("title", ""), epic.get("description", "")]
            accepted.append(f"Épico: \"{epic.get('title', '')}\"")
        if "stories" in blocks:
            sets.append("jira_stories = ?")
            params.append(json.dumps(stories, ensure_ascii=False))
            accepted.append(f"{len(stories)} história(s)")
        if "doneCriteria" in blocks:
            sets.append("done_criteria = ?")
            params.append(data.get("doneCriteria", ""))
            accepted.append("Critérios de pronto")
        if "openQuestions" in blocks:
            sets.append("open_questions = ?")
            params.append(data.get("openQuestions", ""))
            accepted.append("Perguntas abertas")
        if not sets:
            raise HTTPException(422, "Selecione ao menos um bloco")
        sets += ["jira_breakdown_ai_imported_at = ?", "jira_breakdown_ai_edited_after = 0", "updated_at = ?"]
        params += [db.now_iso(), db.now_iso(), card_id]
        conn.execute(f"UPDATE cards SET {', '.join(sets)} WHERE id = ?", params)
        db.log_activity(conn, card_id, "desmembrou", payload.actor,
                        f"{payload.actor or 'Sem nome informado'} desmembrou com IA (antes × depois) — ganhou o selo ✦ Desmembrado com IA. Blocos aceitos: {'; '.join(accepted)}",
                        card["maturity"], card["maturity"])
        conn.commit()
        broadcast()
        return db.get_card(conn, card_id)
    finally:
        conn.close()


class JiraManualIn(BaseModel):
    jiraEpicTitle: str | None = None
    jiraEpicDescription: str | None = None
    jiraEpicKey: str | None = None
    jiraEpicUrl: str | None = None
    jiraStories: list[dict[str, Any]] | None = None
    doneCriteria: str | None = None
    actor: str | None = None


@app.put("/api/cards/{card_id}/jira")
def save_jira(card_id: int, payload: JiraManualIn):
    conn = _conn()
    try:
        changes = {k: v for k, v in payload.model_dump().items() if k != "actor" and v is not None}
        card = _update_card(conn, card_id, changes, payload.actor, "desmembrou", "Editou desmembramento Jira:")
        broadcast()
        return card
    finally:
        conn.close()


def _llm_config() -> dict[str, str] | None:
    if os.environ.get("OPENAI_API_KEY"):
        return {
            "url": os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1") + "/chat/completions",
            "key": os.environ["OPENAI_API_KEY"],
            "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
        }
    if os.environ.get("OPENROUTER_API_KEY"):
        return {
            "url": "https://openrouter.ai/api/v1/chat/completions",
            "key": os.environ["OPENROUTER_API_KEY"],
            "model": os.environ.get("OPENROUTER_MODEL", "openai/gpt-4o-mini"),
        }
    if os.environ.get("DEEPSEEK_API_KEY"):
        return {
            "url": "https://api.deepseek.com/chat/completions",
            "key": os.environ["DEEPSEEK_API_KEY"],
            "model": os.environ.get("DEEPSEEK_MODEL", "deepseek-chat"),
        }
    return None


@app.get("/api/ai/status")
def ai_status():
    cfg = _llm_config()
    return {"configured": bool(cfg), "model": cfg["model"] if cfg else None}


class AiCallIn(BaseModel):
    kind: str
    cardId: int


@app.post("/api/ai/call")
async def ai_call(payload: AiCallIn):
    cfg = _llm_config()
    if not cfg:
        raise HTTPException(503, "Nenhuma chave de IA configurada. Use o modo manual (copiar prompt e colar JSON).")
    conn = _conn()
    try:
        card = _card_or_404(conn, payload.cardId)
        settings = {r["key"]: r["value"] for r in conn.execute("SELECT * FROM settings").fetchall()}
    finally:
        conn.close()
    prompt = build_refine_prompt(card, settings.get("quarter", "Q1"), settings.get("year", "2027")) if payload.kind == "refine" else build_jira_prompt(card, settings.get("quarter", "Q1"), settings.get("year", "2027"))
    async with httpx.AsyncClient(timeout=90) as client:
        resp = await client.post(
            cfg["url"],
            headers={"Authorization": f"Bearer {cfg['key']}", "Content-Type": "application/json"},
            json={"model": cfg["model"], "messages": [{"role": "user", "content": prompt}],
                  "response_format": {"type": "json_object"}},
        )
    if resp.status_code >= 400:
        raise HTTPException(502, f"Erro da API de IA: {resp.status_code} {resp.text[:300]}")
    content = resp.json()["choices"][0]["message"]["content"]
    content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content.strip())
    try:
        return {"data": json.loads(content)}
    except json.JSONDecodeError:
        raise HTTPException(502, "A IA não retornou JSON válido")


# ---------------------------------------------------------------------------
# Export / import
# ---------------------------------------------------------------------------
@app.get("/api/export/json")
def export_json(quarter: str | None = None):
    return JSONResponse(_state(quarter))


@app.get("/api/export/csv")
def export_csv(quarter: str | None = None):
    conn = _conn()
    try:
        q = quarter or _current_quarter(conn)
        cards = db.list_cards(conn, q)
    finally:
        conn.close()
    buf = io.StringIO()
    fields = ["traceCode", "title", "problem", "expectedResult", "smallestDelivery", "pillar",
              "theme", "workType", "size", "month", "impact", "urgency", "effort", "score",
              "squad", "responsible", "originAuthor", "stage", "maturity", "status", "notes"]
    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for c in cards:
        writer.writerow({f: c.get(f, "") for f in fields})
    return StreamingResponse(io.BytesIO(buf.getvalue().encode("utf-8-sig")), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=planejamento-q1-2027.csv"})


class ImportJsonIn(BaseModel):
    state: dict[str, Any]


@app.post("/api/import/json")
def import_json(payload: ImportJsonIn):
    cards = payload.state.get("cards") or []
    conn = _conn()
    try:
        conn.execute("DELETE FROM cards")
        for idx, c in enumerate(cards):
            cols, vals = [], []
            for field, value in c.items():
                col = db.FIELD_MAP.get(field)
                if not col or col in ("id",):
                    continue
                cols.append(col)
                vals.append(_clean_value(field, value))
            if "trace_code" not in cols:
                cols.append("trace_code")
                vals.append(c.get("traceCode") or db.next_trace_code(conn))
            if "created_at" not in cols:
                cols.append("created_at")
                vals.append(db.now_iso())
            if "updated_at" not in cols:
                cols.append("updated_at")
                vals.append(db.now_iso())
            if "quarter" not in cols:
                cols.append("quarter")
                vals.append(c.get("quarter") or _current_quarter(conn))
            conn.execute(f"INSERT INTO cards ({','.join(cols)}) VALUES ({','.join('?' for _ in cols)})", vals)
        conn.commit()
        broadcast()
        return {"imported": len(cards)}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Static frontend
# ---------------------------------------------------------------------------
FRONTEND_DIST = db.ROOT / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(404, "Not found")
    index = FRONTEND_DIST / "index.html"
    if index.exists():
        return FileResponse(index)
    return JSONResponse({"message": "Frontend não compilado. Rode npm run build em frontend/."}, status_code=200)


@app.on_event("startup")
def startup():
    db.init_db()
    db.keep_alive()


if __name__ == "__main__":
    import uvicorn
    db.init_db()
    uvicorn.run(app, host="0.0.0.0", port=8000)
