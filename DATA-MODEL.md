# Modelo de dados

Persistência: SQLite em `data/backlog.db` (WAL + busy_timeout 5000). Tabelas: `cards`, `participants`, `activity`, `votes`, `rounds`, `settings`.

## Card
id, traceCode (ID-001), title, problem, expectedResult, smallestDelivery,
pillar (centralidade|ai_first|aceleracao|eficiencia|null),
theme (seguranca_compliance|automacao|capacidade_performance|lifecycle_hardware|observabilidade|processo_documentacao|null),
workType (projeto|melhoria|correcao_risco|obrigacao_regulatoria|null),
size (P|M|G|null), month (jan|fev|mar|null),
impact/urgency/effort (1–5|null), score = round(impact*urgency/effort, 1) (0 se effort <= 0 ou nulo),
squad (produtos|servicos|a_definir), responsible (nome, opcional),
originAuthor, originalText (imutável), importedAt,
stage (ideias|refinando|pronto|fazendo|validando|feito), sortOrder,
depWho, depWhat, depWhen, depPlanB, noDependency (bool),
risks, noRisks (bool), decisionPending, noDecisionPending (bool),
openQuestions, scoreJustification, notes,
claimedById/claimedByName/claimedAt/claimedMaturity,
reviewerId/reviewerName, lastTreatedBy/At, lastRefinedBy/At,
aiImportedAt, aiEditedAfter, isExample,
status (active|consolidated), consolidatedIntoId, consolidatedAt, consolidatedBy,
jiraEpicTitle, jiraEpicDescription, jiraEpicKey, jiraEpicUrl,
jiraStories[] {title, acceptanceCriteria, estimate, sprint, jiraKey, jiraUrl,
  subtasks[] {title, responsible, jiraKey, jiraUrl}},
doneCriteria (fase Jira), jiraBreakdownAiImportedAt, jiraBreakdownAiEditedAfter,
createdAt, updatedAt.

Campos derivados (calculados na API, não persistidos): maturity (0–4), maturityLabel, checklist (13 itens), missing.

## Participant
id, name (único ignorando acento/caixa), normalized_name, colorIndex, createdAt.

## Round (rodada)
id, name, targetMinutes, goalCardsOutOfLowMaturity, startedAt, finishedAt, summary (JSON: treated, participants, events).

## Vote
id, participantId, cardId, roundId (opcional), createdAt. Máx. 5 por participante, 1 por card.

## Activity (histórico)
id, cardId, type (criou|importou|pegou|liberou|concluiu|revisor|refinou|editou|moveu|votou|consolidou|desfez|desmembrou|excluiu),
participantId, participantName (null = "Sem nome informado"), detail, maturityBefore, maturityAfter, roundId, createdAt.

## Settings
key/value; `previewNotes` (notas de capacidade da prévia).
