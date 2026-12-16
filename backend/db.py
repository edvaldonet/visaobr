"""SQLite persistence layer for Planejamento Q1 2027.

Uses the stdlib sqlite3 module with WAL + busy_timeout so several people can
edit cards at the same time without blocking or overwriting each other.
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
DB_PATH = Path(os.environ.get("BIGROOM_DB", DATA_DIR / "backlog.db"))
SNAPSHOT_PATH = DATA_DIR / "board-snapshot.json"

STAGES = ["ideias", "refinando", "pronto", "fazendo", "validando", "feito"]
STAGE_LABELS = {
    "ideias": "Ideias/Problemas",
    "refinando": "Refinando",
    "pronto": "Pronto pra Big Room",
    "fazendo": "Fazendo",
    "validando": "Validando",
    "feito": "Feito",
}
PILLARS = ["centralidade", "ai_first", "aceleracao", "eficiencia"]
THEMES = [
    "seguranca_compliance",
    "automacao",
    "capacidade_performance",
    "lifecycle_hardware",
    "observabilidade",
    "processo_documentacao",
]
WORK_TYPES = ["projeto", "melhoria", "correcao_risco", "obrigacao_regulatoria"]
SIZES = ["P", "M", "G"]
MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
MONTH_LABELS = {
    "jan": "Janeiro", "fev": "Fevereiro", "mar": "Março",
    "abr": "Abril", "mai": "Maio", "jun": "Junho",
    "jul": "Julho", "ago": "Agosto", "set": "Setembro",
    "out": "Outubro", "nov": "Novembro", "dez": "Dezembro",
}
QUARTERS = {
    "Q1": ["jan", "fev", "mar"],
    "Q2": ["abr", "mai", "jun"],
    "Q3": ["jul", "ago", "set"],
    "Q4": ["out", "nov", "dez"],
}
SQUADS = ["produtos", "servicos", "a_definir"]

# 13-item maturity checklist (source of truth, matches the UI).
MATURITY_ITEMS = [
    ("problem", "Problema preenchido", 1),
    ("theme", "Tema", 2),
    ("expectedResult", "Resultado esperado (mensurável)", 3),
    ("notes_iu", "Notas Impacto/Urgência/Esforço", 3),
    ("pillar", "Pilar da Diretoria", 2),
    ("workType", "Tipo de trabalho", 2),
    ("size", "Tamanho P/M/G", 3),
    ("smallestDelivery", "Menor entrega / escopo do Q1", 4),
    ("month", "Mês alvo (jan/fev/mar)", 4),
    ("squad", "Squad responsável definida (Produtos ou Serviços)", 4),
    ("dependency", "Dependência tratada (de quem/o quê/pra quando/plano B ou \"sem dependência\")", 4),
    ("risks", "Riscos explicitados (preenchidos ou marcados como nenhum)", 4),
    ("decision", "Decisão pendente explicitada (preenchida ou marcada como nenhuma)", 4),
]

CARD_COLUMNS = [
    "id", "trace_code", "title", "problem", "expected_result", "smallest_delivery",
    "pillar", "theme", "work_type", "size", "month", "impact", "urgency", "effort",
    "score", "score_justification", "squad", "responsible", "origin_author",
    "original_text", "imported_at", "stage", "sort_order", "dep_who", "dep_what",
    "dep_when", "dep_plan_b", "no_dependency", "risks", "no_risks",
    "decision_pending", "no_decision_pending", "open_questions", "notes",
    "claimed_by_id", "claimed_by_name", "claimed_at", "claimed_maturity",
    "reviewer_id", "reviewer_name", "last_treated_by", "last_treated_at",
    "last_refined_by", "last_refined_at", "ai_imported_at", "ai_edited_after",
    "is_example", "status", "consolidated_into_id", "consolidated_at",
    "consolidated_by", "jira_epic_title", "jira_epic_description", "jira_epic_key",
    "jira_epic_url", "jira_stories", "done_criteria", "jira_breakdown_ai_imported_at",
    "jira_breakdown_ai_edited_after", "created_at", "updated_at",
]

# camelCase API field -> snake_case column
FIELD_MAP = {
    "traceCode": "trace_code", "title": "title", "problem": "problem", "expectedResult": "expected_result",
    "smallestDelivery": "smallest_delivery", "pillar": "pillar", "theme": "theme",
    "workType": "work_type", "size": "size", "month": "month", "impact": "impact",
    "urgency": "urgency", "effort": "effort", "scoreJustification": "score_justification",
    "squad": "squad", "responsible": "responsible", "originAuthor": "origin_author",
    "originalText": "original_text", "importedAt": "imported_at", "stage": "stage",
    "sortOrder": "sort_order", "depWho": "dep_who", "depWhat": "dep_what",
    "depWhen": "dep_when", "depPlanB": "dep_plan_b", "noDependency": "no_dependency",
    "risks": "risks", "noRisks": "no_risks", "decisionPending": "decision_pending",
    "noDecisionPending": "no_decision_pending", "openQuestions": "open_questions",
    "notes": "notes", "claimedById": "claimed_by_id", "claimedByName": "claimed_by_name",
    "claimedAt": "claimed_at", "claimedMaturity": "claimed_maturity",
    "reviewerId": "reviewer_id", "reviewerName": "reviewer_name",
    "lastTreatedBy": "last_treated_by", "lastTreatedAt": "last_treated_at",
    "lastRefinedBy": "last_refined_by", "lastRefinedAt": "last_refined_at",
    "aiImportedAt": "ai_imported_at", "aiEditedAfter": "ai_edited_after",
    "isExample": "is_example", "status": "status",
    "consolidatedIntoId": "consolidated_into_id", "consolidatedAt": "consolidated_at",
    "consolidatedBy": "consolidated_by", "jiraEpicTitle": "jira_epic_title",
    "jiraEpicDescription": "jira_epic_description", "jiraEpicKey": "jira_epic_key",
    "jiraEpicUrl": "jira_epic_url", "jiraStories": "jira_stories",
    "doneCriteria": "done_criteria",
    "jiraBreakdownAiImportedAt": "jira_breakdown_ai_imported_at",
    "jiraBreakdownAiEditedAfter": "jira_breakdown_ai_edited_after",
    "createdAt": "created_at", "updatedAt": "updated_at",
}
COL_TO_FIELD = {v: k for k, v in FIELD_MAP.items()}

BOOL_FIELDS = {"no_dependency", "no_risks", "no_decision_pending", "ai_edited_after",
               "is_example", "jira_breakdown_ai_edited_after"}
INT_FIELDS = {"impact", "urgency", "effort", "sort_order", "claimed_by_id",
              "claimed_maturity", "reviewer_id", "consolidated_into_id"}
JSON_FIELDS = {"jira_stories"}


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def normalize_text(value: str | None) -> str:
    if not value:
        return ""
    text = unicodedata.normalize("NFD", value)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.lower()
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def normalize_name(value: str | None) -> str:
    return normalize_text(value)


def tokenize(value: str | None) -> set[str]:
    return {t for t in normalize_text(value).split() if len(t) > 1}


def jaccard(a: str | None, b: str | None) -> float:
    ta, tb = tokenize(a), tokenize(b)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def compute_score(impact: Any, urgency: Any, effort: Any) -> float:
    try:
        i = int(impact) if impact is not None else 0
        u = int(urgency) if urgency is not None else 0
        e = int(effort) if effort is not None else 0
    except (TypeError, ValueError):
        return 0.0
    if e <= 0 or i <= 0 or u <= 0:
        return 0.0
    return round((i * u) / e, 1)


def _filled(value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return value.strip() != ""
    return True


def maturity_checklist(card: dict[str, Any]) -> list[dict[str, Any]]:
    """Return the 13 checklist items with done flag and target level.

    Accepts the camelCase card dict produced by row_to_card (and also tolerates
    snake_case keys for direct DB rows).
    """
    def get(camel: str, snake: str) -> Any:
        if camel in card:
            return card.get(camel)
        return card.get(snake)

    items = []
    for key, label, level in MATURITY_ITEMS:
        if key == "notes_iu":
            done = all(_filled(get(k, k)) for k in ("impact", "urgency", "effort"))
        elif key == "squad":
            done = get("squad", "squad") in ("produtos", "servicos")
        elif key == "dependency":
            done = bool(get("noDependency", "no_dependency")) or any(
                _filled(get(k, k)) for k in ("depWho", "depWhat", "depWhen", "depPlanB")
            )
        elif key == "risks":
            done = bool(get("noRisks", "no_risks")) or _filled(get("risks", "risks"))
        elif key == "decision":
            done = bool(get("noDecisionPending", "no_decision_pending")) or _filled(
                get("decisionPending", "decision_pending")
            )
        else:
            done = _filled(get(key, key))
        items.append({"key": key, "label": label, "level": level, "done": bool(done)})
    return items


def compute_maturity(card: dict[str, Any]) -> int:
    items = {i["key"]: i["done"] for i in maturity_checklist(card)}
    if all(items.values()):
        return 4
    if items["problem"] and items["pillar"] and items["theme"] and items["workType"] \
            and items["expectedResult"] and items["size"] and items["notes_iu"]:
        return 3
    if items["pillar"] and items["theme"] and items["workType"]:
        return 2
    if items["problem"]:
        return 1
    return 0


def maturity_label(level: int) -> str:
    return {
        0: "Ideia crua",
        1: "Problema definido",
        2: "Classificado",
        3: "Refinado",
        4: "Pronto pra Big Room",
    }.get(level, "Ideia crua")


_keeper: sqlite3.Connection | None = None


def keep_alive() -> None:
    """Keep one connection open so SQLite never deletes -wal/-shm while the
    server runs (avoids SIGBUS on FUSE mounts when another connection has the
    shared-memory file mapped)."""
    global _keeper
    if _keeper is None:
        _keeper = connect()


def connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=5.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


SCHEMA = """
CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trace_code TEXT,
    title TEXT NOT NULL DEFAULT '',
    problem TEXT DEFAULT '',
    expected_result TEXT DEFAULT '',
    smallest_delivery TEXT DEFAULT '',
    pillar TEXT,
    theme TEXT,
    work_type TEXT,
    size TEXT,
    month TEXT,
    impact INTEGER,
    urgency INTEGER,
    effort INTEGER,
    score REAL DEFAULT 0,
    score_justification TEXT DEFAULT '',
    squad TEXT DEFAULT 'a_definir',
    responsible TEXT DEFAULT '',
    origin_author TEXT DEFAULT '',
    original_text TEXT DEFAULT '',
    imported_at TEXT,
    stage TEXT NOT NULL DEFAULT 'ideias',
    sort_order INTEGER DEFAULT 0,
    dep_who TEXT DEFAULT '',
    dep_what TEXT DEFAULT '',
    dep_when TEXT DEFAULT '',
    dep_plan_b TEXT DEFAULT '',
    no_dependency INTEGER DEFAULT 0,
    risks TEXT DEFAULT '',
    no_risks INTEGER DEFAULT 0,
    decision_pending TEXT DEFAULT '',
    no_decision_pending INTEGER DEFAULT 0,
    open_questions TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    claimed_by_id INTEGER,
    claimed_by_name TEXT,
    claimed_at TEXT,
    claimed_maturity INTEGER,
    reviewer_id INTEGER,
    reviewer_name TEXT,
    last_treated_by TEXT,
    last_treated_at TEXT,
    last_refined_by TEXT,
    last_refined_at TEXT,
    ai_imported_at TEXT,
    ai_edited_after INTEGER DEFAULT 0,
    is_example INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    consolidated_into_id INTEGER,
    consolidated_at TEXT,
    consolidated_by TEXT,
    jira_epic_title TEXT DEFAULT '',
    jira_epic_description TEXT DEFAULT '',
    jira_epic_key TEXT DEFAULT '',
    jira_epic_url TEXT DEFAULT '',
    jira_stories TEXT DEFAULT '[]',
    done_criteria TEXT DEFAULT '',
    jira_breakdown_ai_imported_at TEXT,
    jira_breakdown_ai_edited_after INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT,
    quarter TEXT NOT NULL DEFAULT 'Q1'
);
CREATE TABLE IF NOT EXISTS participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    color_index INTEGER DEFAULT 0,
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    card_id INTEGER,
    type TEXT NOT NULL,
    participant_id INTEGER,
    participant_name TEXT,
    detail TEXT DEFAULT '',
    maturity_before INTEGER,
    maturity_after INTEGER,
    round_id INTEGER,
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    participant_id INTEGER NOT NULL,
    card_id INTEGER NOT NULL,
    round_id INTEGER,
    created_at TEXT,
    UNIQUE(participant_id, card_id)
);
CREATE TABLE IF NOT EXISTS rounds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    target_minutes INTEGER DEFAULT 25,
    goal_cards_out_of_low_maturity INTEGER DEFAULT 5,
    started_at TEXT,
    finished_at TEXT,
    summary TEXT,
    quarter TEXT NOT NULL DEFAULT 'Q1'
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cards_quarter_trace ON cards(quarter, trace_code);
CREATE INDEX IF NOT EXISTS idx_activity_card ON activity(card_id);
CREATE INDEX IF NOT EXISTS idx_votes_card ON votes(card_id);
"""


def _migrate(conn: sqlite3.Connection) -> None:
    card_cols = {r["name"] for r in conn.execute("PRAGMA table_info(cards)").fetchall()}
    if "quarter" not in card_cols:
        conn.execute("ALTER TABLE cards ADD COLUMN quarter TEXT NOT NULL DEFAULT 'Q1'")
    round_cols = {r["name"] for r in conn.execute("PRAGMA table_info(rounds)").fetchall()}
    if "quarter" not in round_cols:
        conn.execute("ALTER TABLE rounds ADD COLUMN quarter TEXT NOT NULL DEFAULT 'Q1'")
    # trace_code was globally UNIQUE; rebuild cards so it is unique per quarter
    idx = conn.execute("PRAGMA index_list(cards)").fetchall()
    has_global_unique = False
    for i in idx:
        if i["unique"] and i["name"].startswith("sqlite_autoindex_cards"):
            cols = [c["name"] for c in conn.execute(f"PRAGMA index_info('{i['name']}')").fetchall()]
            if cols == ["trace_code"]:
                has_global_unique = True
    if has_global_unique:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("ALTER TABLE cards RENAME TO cards_old")
        conn.execute(SCHEMA.split("CREATE TABLE IF NOT EXISTS participants")[0].replace(
            "CREATE TABLE IF NOT EXISTS cards", "CREATE TABLE cards"))
        old_cols = [r["name"] for r in conn.execute("PRAGMA table_info(cards_old)").fetchall()]
        new_cols = [r["name"] for r in conn.execute("PRAGMA table_info(cards)").fetchall()]
        common = [c for c in new_cols if c in old_cols]
        conn.execute(
            f"INSERT INTO cards ({','.join(common)}) SELECT {','.join(common)} FROM cards_old"
        )
        conn.execute("DROP TABLE cards_old")
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_cards_quarter_trace ON cards(quarter, trace_code)")
        conn.execute("PRAGMA foreign_keys=ON")
    conn.commit()


def init_db() -> None:
    conn = connect()
    try:
        conn.executescript(SCHEMA)
        conn.commit()
        _migrate(conn)
        count = conn.execute("SELECT COUNT(*) FROM cards").fetchone()[0]
        if count == 0:
            seed(conn)
    finally:
        conn.close()


def row_to_card(row: sqlite3.Row) -> dict[str, Any]:
    data = dict(row)
    card: dict[str, Any] = {}
    for col, val in data.items():
        field = COL_TO_FIELD.get(col, col)
        if col in BOOL_FIELDS:
            val = bool(val)
        elif col in JSON_FIELDS:
            try:
                val = json.loads(val) if val else []
            except (TypeError, ValueError):
                val = []
        card[field] = val
    card["maturity"] = compute_maturity(card)
    card["maturityLabel"] = maturity_label(card["maturity"])
    card["checklist"] = maturity_checklist(card)
    card["missing"] = [i for i in card["checklist"] if not i["done"]]
    card["score"] = compute_score(card.get("impact"), card.get("urgency"), card.get("effort"))
    return card


def get_card(conn: sqlite3.Connection, card_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
    return row_to_card(row) if row else None


def list_cards(conn: sqlite3.Connection, quarter: str | None = None) -> list[dict[str, Any]]:
    if quarter:
        rows = conn.execute(
            "SELECT * FROM cards WHERE quarter = ? ORDER BY sort_order, id", (quarter,)
        ).fetchall()
    else:
        rows = conn.execute("SELECT * FROM cards ORDER BY sort_order, id").fetchall()
    return [row_to_card(r) for r in rows]


def next_trace_code(conn: sqlite3.Connection, quarter: str | None = None) -> str:
    if quarter:
        rows = conn.execute(
            "SELECT trace_code FROM cards WHERE trace_code LIKE 'ID-%' AND quarter = ?", (quarter,)
        ).fetchall()
    else:
        rows = conn.execute("SELECT trace_code FROM cards WHERE trace_code LIKE 'ID-%'").fetchall()
    max_num = 0
    for r in rows:
        m = re.match(r"ID-(\d+)", r["trace_code"] or "")
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"ID-{max_num + 1:03d}"


def ensure_participant(conn: sqlite3.Connection, name: str | None) -> dict[str, Any] | None:
    if not name or not name.strip():
        return None
    clean = name.strip()
    norm = normalize_name(clean)
    row = conn.execute("SELECT * FROM participants WHERE normalized_name = ?", (norm,)).fetchone()
    if row:
        return dict(row)
    count = conn.execute("SELECT COUNT(*) FROM participants").fetchone()[0]
    cur = conn.execute(
        "INSERT INTO participants (name, normalized_name, color_index, created_at) VALUES (?, ?, ?, ?)",
        (clean, norm, count % 8, now_iso()),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM participants WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


def log_activity(
    conn: sqlite3.Connection,
    card_id: int | None,
    type_: str,
    participant_name: str | None = None,
    detail: str = "",
    maturity_before: int | None = None,
    maturity_after: int | None = None,
    round_id: int | None = None,
) -> None:
    participant = ensure_participant(conn, participant_name) if participant_name else None
    conn.execute(
        """INSERT INTO activity
           (card_id, type, participant_id, participant_name, detail, maturity_before,
            maturity_after, round_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            card_id, type_, participant["id"] if participant else None,
            participant["name"] if participant else None, detail,
            maturity_before, maturity_after, round_id, now_iso(),
        ),
    )


def _seed_card(conn: sqlite3.Connection, data: dict[str, Any], order: int) -> int:
    now = now_iso()
    card = {
        "title": "", "problem": "", "expected_result": "", "smallest_delivery": "",
        "pillar": None, "theme": None, "work_type": None, "size": None, "month": None,
        "impact": None, "urgency": None, "effort": None, "score": 0,
        "score_justification": "", "squad": "a_definir", "responsible": "",
        "origin_author": "Exemplo", "original_text": data.get("title", ""),
        "imported_at": now, "stage": "ideias", "sort_order": order,
        "dep_who": "", "dep_what": "", "dep_when": "", "dep_plan_b": "",
        "no_dependency": 0, "risks": "", "no_risks": 0, "decision_pending": "",
        "no_decision_pending": 0, "open_questions": "", "notes": "",
        "is_example": 1, "status": "active", "jira_stories": "[]",
        "ai_imported_at": None, "ai_edited_after": 0, "quarter": "Q1",
        "created_at": now, "updated_at": now,
    }
    for key, value in data.items():
        col = FIELD_MAP.get(key, key)
        if col in card:
            if col in BOOL_FIELDS:
                value = 1 if value else 0
            elif col in JSON_FIELDS and not isinstance(value, str):
                value = json.dumps(value, ensure_ascii=False)
            card[col] = value
    card["score"] = compute_score(card["impact"], card["urgency"], card["effort"])
    cols = list(card.keys())
    placeholders = ",".join("?" for _ in cols)
    cur = conn.execute(
        f"INSERT INTO cards ({','.join(cols)}) VALUES ({placeholders})",
        [card[c] for c in cols],
    )
    card_id = cur.lastrowid
    conn.execute("UPDATE cards SET trace_code = ? WHERE id = ?", (data.get("traceCode"), card_id))
    return card_id


def seed(conn: sqlite3.Connection) -> None:
    for name in ["Edvaldo", "Fabiano", "Felipe", "Catarina"]:
        ensure_participant(conn, name)

    cards = [
        {
            "traceCode": "ID-001",
            "title": "Hardening e MFA em consoles de gerenciamento (iDRAC/iLO/vCenter)",
            "problem": "Consoles de gerenciamento acessíveis sem segundo fator são ponto de entrada direto para comprometimento da infraestrutura.",
            "expectedResult": "100% dos consoles de gerenciamento com MFA e hardening aplicado, reduzindo a superfície de ataque e atendendo auditoria.",
            "pillar": "centralidade", "theme": "seguranca_compliance", "workType": "obrigacao_regulatoria",
            "size": "G", "month": "jan", "impact": 5, "urgency": 5, "effort": 2,
            "scoreJustification": "Impacto 5 e urgência 5 por risco direto de segurança; esforço 2 por usar ferramentas já disponíveis.",
            "squad": "a_definir", "responsible": "",
            "depWho": "Time de rede; Fornecedor", "depWhat": "Aprovação de mudança e janela de manutenção",
            "depWhen": "Antes do início da execução pós-Big Room", "depPlanB": "Reavaliar hardware legado em descomissionamento",
            "noDependency": False, "risks": "", "noRisks": False,
            "decisionPending": "", "noDecisionPending": False,
            "openQuestions": "Qual o escopo exato de consoles?; Quem aprova a janela?",
            "notes": "Consoles de gerenciamento acessíveis sem segundo fator são ponto de entrada direto para comprometimento da infraestrutura.",
            "stage": "pronto",
        },
        {
            "traceCode": "ID-002",
            "title": "Dashboard de capacidade CPU/memória/storage por cluster com alerta de saturação",
            "problem": "Não há visão consolidada de capacidade por cluster; saturações são descobertas tarde.",
            "expectedResult": "Dashboard com capacidade e alertas de saturação por cluster, reduzindo incidentes por falta de capacidade em 50%.",
            "smallestDelivery": "Dashboard com CPU/memória/storage por cluster e alerta de 80% de uso.",
            "pillar": "centralidade", "theme": "capacidade_performance", "workType": "projeto",
            "size": "M", "month": "jan", "impact": 4, "urgency": 4, "effort": 2,
            "scoreJustification": "Impacto 4 e urgência 4 por risco de saturação; esforço 2 por integrar métricas existentes.",
            "squad": "produtos", "responsible": "Felipe",
            "noDependency": True, "noRisks": True, "noDecisionPending": True,
            "notes": "Prioridade alta para janeiro.", "stage": "pronto",
        },
        {
            "traceCode": "ID-003",
            "title": "Padronizar runbooks de manutenção e passagem de turno",
            "problem": "Runbooks dispersos e passagem de turno sem padrão geram retrabalho e perda de contexto.",
            "expectedResult": "Runbooks padronizados e passagem de turno documentada, reduzindo tempo de diagnóstico em 30%.",
            "smallestDelivery": "Template único de runbook e checklist de passagem de turno.",
            "pillar": "eficiencia", "theme": "processo_documentacao", "workType": "melhoria",
            "size": "P", "month": "jan", "impact": 3, "urgency": 3, "effort": 2,
            "scoreJustification": "Impacto 3 e urgência 3; esforço 2 por ser trabalho de documentação.",
            "squad": "servicos", "responsible": "Catarina",
            "noDependency": True, "noRisks": True, "noDecisionPending": True,
            "notes": "", "stage": "pronto",
        },
        {
            "traceCode": "ID-004",
            "title": "Revisar e reduzir VMs órfãs/snapshots antigos para liberar storage",
            "problem": "VMs órfãs e snapshots antigos consomem storage sem dono e sem visibilidade.",
            "expectedResult": "Storage liberado com inventário de VMs órfãs e política de retenção de snapshots.",
            "smallestDelivery": "Inventário de VMs órfãs e snapshots com plano de limpeza aprovado.",
            "pillar": "eficiencia", "theme": "capacidade_performance", "workType": "melhoria",
            "size": "M", "month": "jan", "impact": 4, "urgency": 3, "effort": 2,
            "scoreJustification": "Impacto 4 por liberar capacidade; urgência 3; esforço 2.",
            "squad": "servicos", "responsible": "Fabiano",
            "noDependency": True, "noRisks": True, "noDecisionPending": True,
            "notes": "", "stage": "pronto",
        },
        {
            "traceCode": "ID-005",
            "title": "Resolver vulnerabilidades críticas dos hosts ESXi",
            "problem": "Hosts ESXi com vulnerabilidades críticas abertas expõem a virtualização a exploração.",
            "expectedResult": "Zero vulnerabilidades críticas abertas nos hosts ESXi até o fim de fevereiro.",
            "smallestDelivery": "Plano de remediação e aplicação dos patches críticos nos hosts prioritários.",
            "pillar": "eficiencia", "theme": "seguranca_compliance", "workType": "correcao_risco",
            "size": "M", "month": "fev", "impact": 5, "urgency": 4, "effort": 3,
            "scoreJustification": "Impacto 5 por risco de segurança; urgência 4; esforço 3 por janelas de manutenção.",
            "squad": "servicos", "responsible": "Fabiano",
            "noDependency": True, "noRisks": True, "noDecisionPending": True,
            "notes": "", "stage": "pronto",
        },
        {
            "traceCode": "ID-006",
            "title": "Monitoramento preditivo de falha de disco/RAID",
            "problem": "Falhas de disco/RAID são detectadas apenas quando o alerta dispara, sem previsão.",
            "expectedResult": "Alertas preditivos de falha de disco/RAID com antecedência mínima de 72h.",
            "smallestDelivery": "Coleta de SMART e alerta preditivo para os clusters prioritários.",
            "pillar": "centralidade", "theme": "observabilidade", "workType": "projeto",
            "size": "M", "month": "fev", "impact": 4, "urgency": 3, "effort": 3,
            "scoreJustification": "Impacto 4 por evitar indisponibilidade; urgência 3; esforço 3.",
            "squad": "produtos", "responsible": "Felipe",
            "noDependency": True, "noRisks": True, "noDecisionPending": True,
            "notes": "", "stage": "pronto",
        },
        {
            "traceCode": "ID-007",
            "title": "Assistente de IA para triagem de incidentes de infraestrutura",
            "problem": "Triagem de incidentes depende de conhecimento tácito e demora para classificar causa provável.",
            "expectedResult": "Assistente sugere causa provável e próximos passos, reduzindo tempo de triagem em 25%.",
            "smallestDelivery": "Protótipo de assistente com base nos runbooks e histórico de incidentes.",
            "pillar": "ai_first", "theme": "automacao", "workType": "projeto",
            "size": "G", "month": "fev", "impact": 4, "urgency": 3, "effort": 4,
            "scoreJustification": "Impacto 4; urgência 3; esforço 4 por depender de dados e integração.",
            "squad": "a_definir", "responsible": "",
            "noDependency": False, "depWho": "Time de segurança; Fornecedor de IA",
            "depWhat": "Aprovação de uso de dados e ferramenta", "depWhen": "Antes do piloto",
            "depPlanB": "Usar dados anonimizados e modelo local",
            "risks": "Dados sensíveis no prompt; Baixa aderência do time",
            "noRisks": False, "decisionPending": "Diretoria: aprovar orçamento de ferramenta de IA",
            "noDecisionPending": False,
            "openQuestions": "Quais fontes de dados podem ser usadas?; Qual o modelo?",
            "notes": "", "stage": "refinando",
        },
        {
            "traceCode": "ID-008",
            "title": "Automatizar provisionamento de VM padrão com template e aprovação",
            "problem": "Provisionar VM padrão é manual, lento e sem padronização entre squads.",
            "expectedResult": "Provisionamento de VM padrão em até 1 dia útil, com template e aprovação registrada.",
            "smallestDelivery": "Fluxo de solicitação com template e aprovação para VMs padrão.",
            "pillar": "aceleracao", "theme": "automacao", "workType": "projeto",
            "size": "M", "month": "mar", "impact": 5, "urgency": 3, "effort": 3,
            "scoreJustification": "Impacto 5 por acelerar entregas; urgência 3; esforço 3.",
            "squad": "produtos", "responsible": "Felipe",
            "noDependency": False, "depWho": "Time de rede; Segurança",
            "depWhat": "Definição de rede e aprovação de segurança", "depWhen": "Antes do go-live",
            "depPlanB": "Usar rede existente e aprovação manual",
            "risks": "Dependência de rede atrasar o go-live",
            "noRisks": False, "decisionPending": "Aprovação do padrão de VLAN/IP",
            "noDecisionPending": False,
            "openQuestions": "Qual o catálogo mínimo de VMs?",
            "notes": "Refinado com IA e editado depois.",
            "stage": "refinando",
            "aiImportedAt": "2026-12-15T10:00:00-03:00", "aiEditedAfter": True,
        },
        {
            "traceCode": "ID-009",
            "title": "Troca programada de hosts fora de garantia (lifecycle)",
            "problem": "Hosts fora de garantia sem plano de substituição aumentam risco de falha e custo de suporte.",
            "expectedResult": "Plano de lifecycle com cronograma de troca dos hosts fora de garantia.",
            "smallestDelivery": "Inventário de hosts fora de garantia e cronograma de troca.",
            "pillar": "eficiencia", "theme": "lifecycle_hardware", "workType": "projeto",
            "size": "G", "month": "mar", "impact": 4, "urgency": 3, "effort": 4,
            "scoreJustification": "Impacto 4; urgência 3; esforço 4 por envolver compra e janela.",
            "squad": "a_definir", "responsible": "",
            "noDependency": False, "depWho": "Compras; Diretoria",
            "depWhat": "Orçamento para reposição", "depWhen": "Antes do início das trocas",
            "depPlanB": "Priorizar hosts com maior risco",
            "risks": "Orçamento não aprovado no Q1",
            "noRisks": False, "decisionPending": "Diretoria: aprovar orçamento de reposição",
            "noDecisionPending": False,
            "openQuestions": "Qual o orçamento disponível?",
            "notes": "", "stage": "refinando",
        },
        {
            "traceCode": "ID-010",
            "title": "Catálogo de serviços de infraestrutura com SLA publicado",
            "problem": "Não existe catálogo único de serviços de infraestrutura nem SLA publicado para os clientes internos.",
            "expectedResult": "Catálogo de serviços publicado com SLA e responsáveis por serviço.",
            "smallestDelivery": "Catálogo mínimo com 10 serviços e SLA acordado.",
            "pillar": "centralidade", "theme": "processo_documentacao", "workType": "projeto",
            "size": "M", "month": "mar", "impact": 3, "urgency": 3, "effort": 3,
            "scoreJustification": "Impacto 3; urgência 3; esforço 3.",
            "squad": "a_definir", "responsible": "",
            "noDependency": True, "noRisks": True, "noDecisionPending": True,
            "openQuestions": "Quais serviços entram no catálogo mínimo?",
            "notes": "", "stage": "refinando",
        },
        {
            "traceCode": "ID-011",
            "title": "Migrar tudo para nuvem pública",
            "problem": "", "pillar": None, "theme": None, "workType": None,
            "notes": "Não evoluiu: custo não avaliado.",
            "stage": "refinando", "claimedByName": "Edvaldo",
        },
        {
            "traceCode": "ID-012",
            "title": "Trocar ferramenta de backup",
            "problem": "", "pillar": None, "theme": None, "workType": None,
            "notes": "Não evoluiu: sem problema definido.",
            "stage": "refinando", "claimedByName": "Edvaldo",
        },
        {
            "traceCode": "ID-013",
            "title": "Criar laboratório de testes permanente",
            "problem": "Hipótese (a confirmar): O time de bare-metal e virtualização não dispõe de um ambiente isolado e permanente para validar mudanças, atualizações e testes de hardware/recursos ociosos disponíveis e publicar o desenho de arquitetura e regras de uso (a confirmar conforme validação da hipótese).",
            "expectedResult": "Ambiente de laboratório permanente provisionado e documentado, reduzindo a zero as validações descartadas diretamente em produção e diminuindo o tempo de validação de mudanças.",
            "smallestDelivery": "Definir o escopo mínimo do laboratório, inventariar hardware/recursos ociosos disponíveis e publicar o desenho de arquitetura e regras de uso (a confirmar conforme validação da hipótese).",
            "pillar": "eficiencia", "theme": "lifecycle_hardware", "workType": "projeto",
            "size": "G", "month": "mar", "impact": 3, "urgency": 2, "effort": 4,
            "scoreJustification": "Impacto 3 (a confirmar) por apoiar entregas e testes de bare-metal/virtualização com segurança; Urgência 2 (a confirmar) por não haver incidente ativo; Esforço 4 (a confirmar) por depender de orçamento, espaço e governança.",
            "squad": "a_definir", "responsible": "",
            "depWho": "Gestão / Áreas de orçamento e infraestrutura (a confirmar)",
            "depWhat": "Aprovação de orçamento e disponibilidade de espaço físico (a confirmar)",
            "depWhen": "Antes do início da execução pós-Big Room (Fev/2027, a confirmar)",
            "depPlanB": "Reaproveitar hardware legado em descomissionamento ou criar um laboratório lógico sob demanda em capacidade ociosa existente (a confirmar)",
            "noDependency": False,
            "risks": "Card ser cortado na Big Room por falta de dono e orçamento; Escopo crescer além da capacidade de manutenção do time sem PO/PM; Equipamentos ficarem subutilizados ou desatualizados sem governança de uso (a confirmar).",
            "noRisks": False,
            "decisionPending": "Gestão / Liderança da área (a confirmar): aprovar a priorização frente à falta de orçamento atual e definir se o laboratório será físico ou lógico.",
            "noDecisionPending": False,
            "openQuestions": "Quem propôs esta ideia e qual dor concreta acontece hoje pela falta do laboratório?; Quem é afetado hoje, com que frequência e qual o impacto real (incidentes, atrasos ou retrabalho)?; Existe orçamento disponível para Q1/2027 ou o laboratório precisará usar hardware ocioso/legado?; O laboratório precisa contemplar bare-metal físico, apenas virtualização ou ambos?; Quem assumirá o papel de dono para defender o card na Big Room e manter o ambiente?",
            "notes": "Não evoluiu: sem dono nem orçamento. Precisa de validação da hipótese e definição de dono antes da Big Room na segunda quinzena de janeiro.",
            "stage": "ideias",
            "aiImportedAt": "2026-12-16T00:28:00-03:00", "aiEditedAfter": False,
        },
        {
            "traceCode": "ID-014",
            "title": "Automatizar relatórios em planilha",
            "problem": "", "pillar": None, "theme": None, "workType": None,
            "notes": "Não evoluiu: duplicada.",
            "stage": "ideias",
        },
        {
            "traceCode": "ID-015",
            "title": "Avaliar nova plataforma de virtualização",
            "problem": "", "pillar": None, "theme": None, "workType": None,
            "notes": "Não evoluiu: depende da Diretoria.",
            "stage": "refinando",
        },
    ]

    ids: dict[str, int] = {}
    for idx, data in enumerate(cards):
        card_id = _seed_card(conn, data, idx)
        ids[data["traceCode"]] = card_id
        log_activity(
            conn, card_id, "criou", "Exemplo",
            f"Exemplo criou o card {data['traceCode']} no painel. Registro anterior ao histórico detalhado — autor não foi gravado na época.",
            maturity_after=compute_maturity(row_to_card(conn.execute("SELECT * FROM cards WHERE id=?", (card_id,)).fetchone())),
        )

    # Seed the detailed history shown in the screenshots for ID-013.
    cid = ids["ID-013"]
    log_activity(conn, cid, "pegou", "Edvaldo", "Edvaldo pegou pra tratar", maturity_before=3, maturity_after=3)
    log_activity(conn, cid, "liberou", "Edvaldo", "Edvaldo liberou o card (estava com Edvaldo)", maturity_before=3, maturity_after=3)
    log_activity(conn, cid, "refinou", None, "Sem nome informado refinou com IA (importação aceita) — ganhou o selo ✦ Refinado com IA. Registro anterior ao histórico detalhado — quem importou não foi gravado na época.", maturity_before=0, maturity_after=3)
    log_activity(conn, cid, "refinou", None, "Sem nome informado refinou com IA (importação aceita no antes × depois) — ganhou o selo ✦ Refinado com IA. Campos aceitos (21): Problema preenchido: \"Hipótese (a confirmar): ...\"; Resultado esperado preenchido; Pilar da Diretoria: sem definição → Eficiência operacional; Tema: sem definição → Lifecycle de hardware; Tipo de trabalho: sem definição → Projeto; Tamanho: sem definição → G — grande; Mês alvo: sem definição → Março/2027; Nota de impacto: sem nota → 3; Nota de urgência: sem nota → 2; Nota de esforço: sem nota → 4; Dependência — de quem preenchida; Dependência — o quê preenchida; Dependência — pra quando preenchida; Dependência — plano B preenchido; Decisão pendente preenchida; Menor entrega preenchida; Notas preenchidas.", maturity_before=0, maturity_after=3)

    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
        ("previewNotes", "Janeiro é curto (feriados e férias). Reservar 20–30% da capacidade para operação/incidente."),
    )
    conn.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", ("quarter", "Q1"))
    conn.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", ("year", "2027"))
    conn.commit()


def ensure_default_settings(conn: sqlite3.Connection) -> None:
    conn.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", ("quarter", "Q1"))
    conn.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", ("year", "2027"))
    conn.commit()


def get_state(conn: sqlite3.Connection, quarter: str | None = None) -> dict[str, Any]:
    ensure_default_settings(conn)
    settings = {r["key"]: r["value"] for r in conn.execute("SELECT * FROM settings").fetchall()}
    q = quarter or settings.get("quarter") or "Q1"
    cards = list_cards(conn, q)
    card_ids = [c["id"] for c in cards]
    participants = [dict(r) for r in conn.execute("SELECT * FROM participants ORDER BY id").fetchall()]
    if card_ids:
        placeholders = ",".join("?" for _ in card_ids)
        activity = [dict(r) for r in conn.execute(
            f"SELECT * FROM activity WHERE card_id IN ({placeholders}) OR card_id IS NULL ORDER BY id DESC LIMIT 500",
            card_ids,
        ).fetchall()]
        votes = [dict(r) for r in conn.execute(
            f"SELECT * FROM votes WHERE card_id IN ({placeholders}) ORDER BY id", card_ids
        ).fetchall()]
    else:
        activity = [dict(r) for r in conn.execute(
            "SELECT * FROM activity WHERE card_id IS NULL ORDER BY id DESC LIMIT 500"
        ).fetchall()]
        votes = []
    rounds = [dict(r) for r in conn.execute(
        "SELECT * FROM rounds WHERE quarter = ? ORDER BY id DESC", (q,)
    ).fetchall()]
    active = [c for c in cards if c.get("status") != "consolidated"]
    consolidated = [c for c in cards if c.get("status") == "consolidated"]
    imported = [c for c in cards if c.get("origin_author") and c.get("origin_author") != "Exemplo"]
    stats = {
        "imported": len(imported),
        "active": len(active),
        "consolidated": len(consolidated),
        "total": len(cards),
        "aiRefined": sum(1 for c in cards if c.get("aiImportedAt")),
        "examples": sum(1 for c in cards if c.get("isExample")),
        "inTreatment": sum(1 for c in active if c.get("claimedByName")),
        "inCut": sum(1 for c in active if c.get("stage") == "pronto" or c.get("maturity") == 4),
    }
    return {
        "cards": cards,
        "participants": participants,
        "activity": activity,
        "votes": votes,
        "rounds": rounds,
        "settings": settings,
        "stats": stats,
        "quarter": q,
        "serverTime": now_iso(),
    }
