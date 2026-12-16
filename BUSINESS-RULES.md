# Regras de negócio — Planejamento Q1 2027 (verdade única)

Este documento consolida as regras fechadas que valem para backend, frontend e IA.

## 1. Identidade e exclusão
- O seletor global **"Tratando agora: — quem é você? —"** é opcional.
- Sem nome selecionado, ações no histórico gravam `participantName = null` e a UI exibe **"Sem nome informado"**.
- Para assumir um card (`claimedBy`), o nome é obrigatório. Nome novo entra na base automaticamente, sem duplicar (comparação ignora acentos e caixa).
- Cards de exemplo têm `isExample = true` e `originAuthor = "Exemplo"`.
- **Exclusão definitiva só para `isExample = true`.** Cards reais nunca são excluídos: apenas consolidados como duplicata ou movidos entre etapas.

## 2. Maturidade (13 itens, 4 níveis)
A fonte da verdade é o checklist de 13 itens da tela:

| # | Item | Nível |
|---|---|---|
| 1 | Problema preenchido | 1/4 |
| 2 | Pilar da Diretoria | 2/4 |
| 3 | Tema | 2/4 |
| 4 | Tipo de trabalho | 2/4 |
| 5 | Resultado esperado (mensurável) | 3/4 |
| 6 | Tamanho P/M/G | 3/4 |
| 7 | Notas Impacto/Urgência/Esforço | 3/4 |
| 8 | Menor entrega / escopo do Q1 | 4/4 |
| 9 | Mês alvo (jan/fev/mar) | 4/4 |
| 10 | Squad responsável definida (Produtos ou Serviços) | 4/4 |
| 11 | Dependência tratada (de quem/o quê/pra quando/plano B ou "sem dependência") | 4/4 |
| 12 | Riscos explicitados (preenchidos ou "sem riscos conhecidos") | 4/4 |
| 13 | Decisão pendente explicitada (preenchida ou "sem decisão pendente") | 4/4 |

- `noDependency`, `noRisks` e `noDecisionPending` contam como item preenchido quando `true`.
- Nível calculado: 0/4 Ideia crua · 1/4 Problema definido · 2/4 Classificado · 3/4 Refinado · 4/4 Pronto pra Big Room.
- Mover para **Pronto pra Big Room** com maturidade < 4/4 é permitido, mas dispara aviso âmbar não bloqueante listando os itens pendentes.
- Critérios de pronto/aceite são fase Jira e não entram na maturidade.

## 3. Score e corte Q1
- `score = (impact * urgency) / effort`, arredondado para 1 casa decimal; `0` se `effort <= 0` ou nulo.
- A aba **"Prévia Q1 (N no corte)"** lista cards ativos em `Pronto pra Big Room` **ou** com maturidade `4/4`, ordenados por `score` decrescente e votos como desempate.

## 4. Duplicatas e votação
- Similaridade: normalização (lowercase, sem acentos/pontuação) + **Jaccard sobre tokens**, limiar configurável (padrão **60%**).
- Consolidação: usuário escolhe o card principal (ou título consolidado) e confirma. Consolidadas recebem `status = 'consolidated'`, saem do Kanban ativo, permanecem no **total rastreável** e podem ser desfeitas.
- Votos: máximo **5 por participante**, 1 por card; `roundId` opcional. Servem de desempate no ranking do corte.

## 5. IA e Jira
- `refinar-card.schema.json` endurecido: `required` + `noRisks` + `noDecisionPending`.
- `desmembrar-jira.schema.json` endurecido: `jiraKey` e `jiraUrl` opcionais em épico, histórias e subtasks.
- "Refinar com IA" e "Desmembrar com IA" funcionam:
  - via API, se `OPENAI_API_KEY`, `OPENROUTER_API_KEY` ou `DEEPSEEK_API_KEY` estiver configurada; ou
  - por **importação/colagem manual de JSON** (modo offline/copiloto: copiar prompt pronto e colar retorno).
- Toda importação de IA passa por antes × depois campo a campo com checkbox e registra o diff no histórico (`Campos aceitos (N): ...`).
- Notas fora de 1–5 são recusadas com erro claro.

## 6. Persistência e tempo real
- SQLite em arquivo único `data/backlog.db` com `PRAGMA journal_mode=WAL;` e `PRAGMA busy_timeout=5000;`.
- Tabelas: `cards`, `activity`, `votes`, `rounds`, `settings` (+ `participants`).
- Seed automático na primeira execução (banco vazio) com 15 cards de exemplo e participantes Edvaldo, Fabiano, Felipe, Catarina.
- SSE em `/api/stream`; fallback de polling a cada 2s no frontend.
- Frontend estático (`frontend/dist`) servido pelo FastAPI na porta `8000` (`0.0.0.0:8000`).
