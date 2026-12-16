# VisãoBR — aplicação completa

Sistema de planejamento trimestral (VisãoBR) para time de computing (bare-metal e virtualização), ~10 pessoas, 2 squads (Produtos e Serviços), sem PO/PM. Objetivo: triar ~50 ideias, refinar em rodadas colaborativas e fechar a prévia para a Big Room da segunda quinzena de janeiro/2027.

## Stack
- **Backend:** Python + FastAPI + Uvicorn + `sqlite3` nativo (sem ORM), SSE em `/api/stream`.
- **Frontend:** React + Vite + TypeScript + Tailwind CSS + `lucide-react`.
- **Banco:** arquivo único `data/backlog.db` (WAL + busy_timeout 5000), seed automático na primeira execução.
- **Servir tudo em uma porta:** o FastAPI serve `frontend/dist` em `0.0.0.0:8000`.

## Instalação e execução
```bash
# 1) Backend
pip install -r backend/requirements.txt

# 2) Frontend
cd frontend && npm install && npm run build && cd ..

# 3) Rodar o sistema completo (API + frontend na porta 8000)
python backend/app.py
# ou: uvicorn backend.app:app --host 0.0.0.0 --port 8000
```
Acesse `http://localhost:8000` (ou `http://<ip-da-maquina>:8000` na rede local).

### Desenvolvimento do frontend
```bash
cd frontend && npm run dev   # Vite em :5173 com proxy /api -> :8000
```

## IA (opcional)
Sem chave, use o modo manual: copie o prompt pronto no card e cole o JSON de retorno. Com chave configurada, o botão "Chamar IA" funciona direto:
```bash
export OPENAI_API_KEY=...        # ou OPENROUTER_API_KEY / DEEPSEEK_API_KEY
```

## Documentação
- [INSTRUCTIONS.md](./INSTRUCTIONS.md) — backup com data/hora e como iniciar o VisãoBR
- [SPEC.md](./SPEC.md) — especificação funcional
- [BUSINESS-RULES.md](./BUSINESS-RULES.md) — regras de negócio fechadas (verdade única)
- [DATA-MODEL.md](./DATA-MODEL.md) — entidades e campos
- [PROMPTS.md](./PROMPTS.md) — prompts de IA
- [schemas/](./schemas) — JSON Schemas das respostas de IA
- [figuras/](./figuras) — capturas das telas de referência
- [data/board-snapshot.json](./data/board-snapshot.json) — snapshot resumido original

## Estrutura
```
backend/    app.py (FastAPI), db.py (SQLite + seed), requirements.txt
frontend/   React + Vite + TS + Tailwind (src/components)
data/       backlog.db (gerado) + board-snapshot.json
schemas/    refinar-card.schema.json, desmembrar-jira.schema.json
figuras/    capturas das telas
```
