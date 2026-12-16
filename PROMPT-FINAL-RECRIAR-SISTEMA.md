# Planejamento Q1 2027 — Requisitos + Prompt detalhado da versão final

Documento para recriar o sistema do zero (teste de reconstrução) em qualquer
stack ou com qualquer IA de código. Contém: contexto, requisitos funcionais,
regras de negócio, modelo de dados, prompts internos de IA, critérios de
aceite do teste e, no final, o PROMPT MESTRE pronto para colar.

---

## 1. Contexto e objetivo

- Área de computing (bare-metal e virtualização), ~10 pessoas, **sem PO/PM**.
- **2 squads: Produtos e Serviços.**
- Planejamento do **Q1/2027**: fechar uma prévia nesta semana para o chefe
  ("um cheiro bem próximo do que vamos levar"), **Big Room na segunda
  quinzena de janeiro/2027** bate o martelo, depois desmembra no Jira.
- Entrada: ~50 ideias cruas do time. Saída: corte de 3–5 entregas grandes
  distribuídas em jan/fev/mar, com dependências, riscos e decisões pendentes.
- Maior preocupação: **as pessoas interagirem** — dinâmica colaborativa,
  interativa e divertida, sem whiteboard.
- Idioma da interface: português direto, simples, sem enrolação.
- Bom no celular e no desktop.

### Pilares da Diretoria (etiqueta dentro do card, nunca coluna)
Centralidade no cliente · AI First · Aceleração do negócio ·
Eficiência operacional.

### Temas (etiqueta)
Segurança e compliance · Automação · Capacidade/performance ·
Lifecycle de hardware · Observabilidade · Processo/documentação.

### Tipos de trabalho (etiqueta)
Projeto · Melhoria · Correção de risco · Obrigação regulatória.

---

## 2. Regras de ouro (inegociáveis)

1. **Nenhuma ideia é excluída.** Importação com rastreabilidade total:
   ID próprio (ID-001…), texto original imutável, origem/autor, data.
   Duplicadas são consolidadas com histórico e desfazer — nunca apagadas.
2. **Pilar/tema/tipo são etiquetas dentro do card** (máx. 1 de cada camada).
   Coluna é etapa de refinamento.
3. **Maturidade mede elegibilidade pra Big Room**, não prontidão de sprint.
   Critérios de pronto/aceite são fase Jira e não bloqueiam avanço.
4. **IA sugere, humano decide.** Toda importação de IA passa por
   antes × depois campo a campo, com checkbox. Nada entra automático.
5. **Histórico completo por card**: quem fez o quê, quando, de onde pra onde,
   desde a criação até o desmembramento. Nunca se apaga.
6. **Copiar é copiar**: botão "copiar" joga na área de transferência e
   confirma; baixar arquivo só em botão rotulado "Baixar/Exportar".
7. **Óbvio onde clicar**: botão explícito "Abrir e tratar →", título com
   cara de link, card inteiro clicável, ajuda curta "Toque para abrir e tratar".

---

## 3. Requisitos funcionais

### 3.1 Kanban de refinamento
Colunas: **Ideias/Problemas → Refinando → Pronto pra Big Room → Fazendo →
Validando → Feito**. Arrastar no desktop; setas/botões no celular.
Filtros por pilar, tema, tipo, squad, mês; busca por texto e por ID;
ordenação por nota. Contadores de rastreabilidade visíveis:
importadas · ativas · consolidadas · total.

### 3.2 Card
Campos: título; problema (1 frase); resultado esperado mensurável;
menor entrega/escopo do Q1; pilar; tema; tipo; tamanho P/M/G;
mês alvo (jan/fev/mar); notas Impacto/Urgência/Esforço (1–5) e nota
calculada **I×U/E**; justificativa das notas; **squad responsável**
(Produtos/Serviços/A definir); **responsável por tocar** (opcional, pessoa);
**origem/autor da ideia** (quem deu a ideia — diferente de quem toca);
dependência (de quem / o quê / pra quando / plano B, ou "sem dependência");
riscos (ou "sem riscos conhecidos"); decisão pendente (ou "sem decisão
pendente"); perguntas abertas; notas livres.
Campos de vários valores: ajuda breve com o separador —
"separe por ponto e vírgula (;) — ex.: Time de rede; Compras; Janela de
manutenção" — e exibição dos valores em chips.

### 3.3 Maturidade (selo explícito no card)
Tag: **"Maturidade N/4 · Nome ●●○○"**.
- 0/4 Ideia crua
- 1/4 Problema definido
- 2/4 Classificado (pilar + tema + tipo)
- 3/4 Refinado (+ resultado mensurável, tamanho, notas I/U/E)
- 4/4 Pronto pra Big Room (+ menor entrega, mês alvo, squad definida,
  dependência tratada, riscos/decisão explicitados)
Visual do que falta: campo pendente com borda/fundo âmbar e selo
"Precisa pra avançar → N/4" ou "Falta pra 4/4"; checklist de maturidade
clicável (rola até o campo, foca, pisca o contorno); botão
"Ir para o que falta"; contador "X de 13 itens preenchidos"; destaque some
em tempo real ao preencher; aviso flutuante ao subir de nível;
selo no kanban "Falta N item(ns) pra 4/4".
Teste de prontidão: alguém de fora lê o card e explica a entrega em 1 minuto.

### 3.4 Importação em lote + duplicadas + consolidação
Colar ~50 linhas de uma vez (título — problema, ou só título; aceitar
também |, ; e coluna de planilha), informando origem/autor e data do lote.
Tudo entra em Ideias/Problemas, inclusive duplicadas (sinalizadas, não
apagadas). Aba **Duplicadas**: análise de semelhança de título/problema
(normalizar acentos/caixa) sugere grupos com % de semelhança; usuário
escolhe o card principal (ou título consolidado) e confirma.
Consolidadas: status "Consolidada em ID-XXX", fora do fluxo ativo,
histórico "juntou ID-… em [data] por [quem]", links para os originais,
desfazer restaura. Prévia e contadores consideram só cards ativos.

### 3.5 Refinar com IA (por card)
Botão em cada card, habilitado com **título OU problema** (só bloqueia com
os dois vazios: "preenche o título ou o problema"). Abre modal com prompt
pronto preenchido (dados do card + contexto do time/pilares/temas/tipos/
maturidade). Sem problema: IA infere hipótese começando com
"Hipótese (a confirmar):" + perguntas abertas. Sem título: sugere título.
IA responde **somente JSON** (schema na seção 5). Importação colando o JSON
ou enviando arquivo .json; validação com erros claros (ex.: nota fora de
1–5 é recusada mantendo o valor atual); **antes × depois campo a campo**
com checkbox, maturidade antes → depois recalculada, botões
"Importar selecionados"/"Descartar"; sugestão de mover para
Pronto pra Big Room se atingir 4/4. Selo roxo **"✦ Refinado com IA · data"**
(+ "editado depois" se editado manualmente). Copiar prompt = clipboard.

### 3.6 Modo colaborativo de refinamento
Participantes por nome (cor/iniciais). Fluxo principal:
1. **"Pegar pra tratar"** abre seleção de nome: campo **"Digite seu nome"**
   primeiro, sempre visível e focado; lista de cadastrados abaixo como
   atalho ("Ou toque num nome já cadastrado"). Enter confirma.
2. Nome novo **alimenta a base automaticamente**, sem duplicar
   (ignorar acento/caixa). Último nome usado vem sugerido.
3. Card mostra selo **"Em tratamento por [nome]"** + horário/tempo decorrido;
   **bloqueio** se outra pessoa já pegou (com aviso de quem está tratando).
4. **Liberar** devolve para a fila; **Concluir tratamento** registra quem
   tratou, maturidade antes/depois e move para Refinando/Pronto pra Big Room.
5. Ao concluir (e no detalhe do card), escolher **revisor em par**:
   mesma seleção de nome, opcional (pular), obrigatoriamente outra pessoa.
6. **Rodadas**: nome, duração alvo (ex.: 25 min), cronômetro, meta de cards
   saindo de 0/4–1/4, resumo ao encerrar (tratados, participantes,
   maturidade antes/depois).
7. **Votação**: 5 votos por pessoa nos candidatos ao Q1 (1 por card),
   6º voto recusado, ranking para apoiar o corte.
8. **Placar**: cards por maturidade, progresso da semana, ranking leve de
   participação, atividade recente com horário.
9. **"Resumo pro chefe"** em Markdown (copiar/baixar): maturidade, quem
   trata o quê, votos, corte atual, rastreabilidade.
Nota de arquitetura: na versão Muse é cockpit do facilitador (uma pessoa
conduz e registra pelo time, sem edição simultânea). Recriando fora,
implementar multiusuário em tempo real (presença, claim com lock otimista,
atualização ao vivo) — é o desejo original.

### 3.7 Histórico completo
Linha do tempo cronológica no detalhe do card, com data/hora e autor
(ou "sem nome informado"): criação/importação (ID, origem, texto original);
pegar/liberar/concluir; revisor; refinamento com IA (campos aceitos,
maturidade antes/depois); edições manuais campo a campo (de→para);
movimentações entre colunas (origem/destino/quem); votos;
consolidação/desfazer; desmembramento Jira; exclusão.
Selo no card: **"Refinado por [nome] · data"** e seção
"Quem já refinou este card". Cards antigos mostram data real de criação
sem inventar autor.

### 3.8 Prévia Q1
Aba com o corte: cards Prontos pra Big Room agrupados por mês (jan/fev/mar),
contagem por pilar e por squad, dependências, decisões pendentes,
fronteira do corte (primeiros que ficaram de fora), notas de capacidade
editáveis (janeiro curto; 20–30% para operação/incidente).
Copiar/baixar Markdown; exportar/importar JSON e CSV.

### 3.9 Desmembramento Jira (fase Big Room/depois)
Seção recolhida no card, **sem bloquear maturidade**:
**Pilar → Épico** (título, descrição/objetivo, chave/link) →
**Histórias** editáveis (título "Como [quem], quero [o quê], para
[resultado]" ou livre; critérios de aceite separados por ;; estimativa em
pontos ou P/M/G; sprint alvo; chave/link) → **Subtasks** por história
(título; responsável e chave opcionais). Critérios de pronto moram aqui.
Botão **"Desmembrar com IA"** (ideal em 4/4; aviso se ainda não estiver):
prompt pronto, JSON de volta (schema na seção 5), antes × depois por bloco
(épico, histórias/subtasks, critérios de pronto, perguntas abertas),
selo "✦ Desmembrado com IA" e selo no painel
"Jira: épico · N histórias · M subtasks". Copiar/baixar Markdown pronto
para criar no Jira manualmente.

### 3.10 Dados iniciais
15 cards de exemplo distribuídos entre os temas, marcados como exemplo e
apagáveis num botão só: 10 refinados (6 em Pronto pra Big Room, 4 em
Refinando) e 5 crus que não evoluíram, com motivo:
1. Hardening e MFA em consoles de gerenciamento — Segurança e compliance
2. Dashboard de capacidade por cluster — Capacidade/performance
3. Padronizar runbooks e passagem de turno — Processo/documentação
4. Limpar VMs órfãs e snapshots antigos — Capacidade/performance
5. Resolver vulnerabilidades críticas dos hosts ESXi — Segurança e compliance
6. Monitoramento preditivo de disco/RAID — Observabilidade
7. Assistente de IA para triagem de incidentes — Automação / AI First
8. Automatizar provisionamento de VM padrão — Automação
9. Troca de hosts fora de garantia — Lifecycle de hardware
10. Catálogo de serviços com SLA publicado — Processo/documentação
11. Migrar tudo para nuvem pública — não evoluiu: custo não avaliado
12. Trocar ferramenta de backup — não evoluiu: sem problema definido
13. Criar laboratório de testes permanente — não evoluiu: sem dono/orçamento
14. Automatizar relatórios em planilha — não evoluiu: duplicada
15. Avaliar nova plataforma de virtualização — não evoluiu: depende da Diretoria
Participantes iniciais: Edvaldo, Fabiano, Felipe, Catarina.

---

## 4. Modelo de dados

Card: id, traceCode, title, problem, expectedResult, smallestDelivery,
pillar, theme, workType, size, month, impact, urgency, effort,
scoreJustification, squad, responsible, originAuthor, originalText,
importedAt, stage, sortOrder, depWho, depWhat, depWhen, depPlanB,
noDependency, risks, noRisks, decisionPending, noDecisionPending,
openQuestions, notes, claimedById/Name/At/Maturity, reviewerId/Name,
lastTreatedBy/At, lastRefinedBy/At, aiImportedAt, aiEditedAfter, isExample,
consolidatedIntoId/At/By, jiraEpicTitle/Description/Key,
jiraStories[] {title, acceptanceCriteria, estimate, sprint, jiraKey,
subtasks[] {title, responsible, jiraKey}}, doneCriteria,
jiraBreakdownAiImportedAt/EditedAfter, createdAt, updatedAt.
Enums: pillar ∈ {centralidade, ai_first, aceleracao, eficiencia};
theme ∈ {seguranca_compliance, automacao, capacidade_performance,
lifecycle_hardware, observabilidade, processo_documentacao};
workType ∈ {projeto, melhoria, correcao_risco, obrigacao_regulatoria};
squad ∈ {produtos, servicos, a_definir}; month ∈ {jan, fev, mar};
stage ∈ {ideias, refinando, pronto, fazendo, validando, feito}.

Participant: id, name (único ignorando acento/caixa), colorIndex.
Round: id, name, targetMinutes, goal, startedAt, finishedAt, summary.
Vote: participantId + cardId (máx. 5/pessoa, 1/card).
Activity: id, cardId, type, participantId/Name, detail,
maturityBefore/After, roundId, createdAt.
Settings: previewNotes.

---

## 5. Schemas JSON das respostas de IA

### Refinar card
```json
{"title":"string","problem":"string","expectedResult":"string",
"smallestDelivery":"string",
"pillar":"centralidade|ai_first|aceleracao|eficiencia",
"theme":"seguranca_compliance|automacao|capacidade_performance|lifecycle_hardware|observabilidade|processo_documentacao",
"workType":"projeto|melhoria|correcao_risco|obrigacao_regulatoria",
"size":"P|M|G","month":"jan|fev|mar","squad":"produtos|servicos|a_definir",
"impact":1,"urgency":1,"effort":1,"scoreJustification":"string",
"depWho":"valores separados por ;","depWhat":"string","depWhen":"string",
"depPlanB":"string","noDependency":false,"risks":"separados por ;",
"decisionPending":"string","openQuestions":"separadas por ;","notes":"string"}
```

### Desmembrar para o Jira
```json
{"epic":{"title":"string","description":"string"},
"stories":[{"title":"Como..., quero..., para...",
"acceptanceCriteria":"separados por ;","estimate":"string","sprint":"string",
"subtasks":[{"title":"string","responsible":"string"}]}],
"doneCriteria":"separados por ;","openQuestions":"separadas por ;"}
```

---

## 6. Prompts internos

**Triagem em lote:** agrupar duplicadas; ligar a pilar (sem pilar = fora da
prévia); pontuar I/U/E com nota I×U/E; cortar 3–5 entregas grandes;
distribuir jan/fev/mar (janeiro curto, 20–30% operação); fechar com fora
do corte, decisões da Diretoria e perguntas abertas; tabelas curtas,
começar pelo corte; não inventar, marcar "a confirmar".

**Refinar card:** contexto do time + dados do card; refinar sem inventar;
hipótese marcada quando faltar problema; responder só JSON do schema.

**Desmembrar Jira:** a partir do card 4/4, propor épico/histórias/subtasks/
critérios/estimativas sem inventar; responder só JSON do schema.

---

## 7. Critérios de aceite do teste de reconstrução

1. Importar 50 linhas com 5 duplicadas: entram as 50, IDs sequenciais,
   duplicadas sinalizadas, nenhuma apagada.
2. Consolidar um grupo e desfazer: histórico registra os dois movimentos.
3. Card só com título: Refinar com IA habilitado; importar JSON sobe a
   maturidade e ganha selo ✦; JSON com nota 9 é recusado com aviso.
4. Pegar card com nome novo: entra na base; segunda pessoa tentando o
   mesmo card é bloqueada; concluir pede revisor diferente.
5. Votar 5 vezes ok; 6º voto recusado.
6. Card 3/4 sem squad: campo âmbar, checklist clicável leva ao campo;
   escolher squad sobe para 4/4 com aviso.
7. Copiar prompt/prévia/resumo: clipboard, sem download.
8. Prévia mostra corte por mês, pilares, dependências e fronteira.
9. Desmembrar com IA num 4/4: antes × depois por bloco e selo Jira.
10. Histórico de um card conta a história inteira, com autores e datas.

---

## 8. PROMPT MESTRE (colar para recriar o sistema)

```text
Construa um sistema web completo chamado "Planejamento Q1 2027", em
português direto e simples, bom no celular e no desktop, com dados
persistidos. Contexto: área de computing (bare-metal e virtualização),
~10 pessoas, 2 squads (Produtos e Serviços), sem PO/PM, planejando o
Q1/2027 a partir de ~50 ideias cruas, com prévia para o chefe e Big Room
na segunda quinzena de janeiro/2027 para bater o martelo; depois o
desmembramento vai para o Jira.

Pilares da Diretoria (etiqueta dentro do card, nunca coluna):
Centralidade no cliente, AI First, Aceleração do negócio, Eficiência
operacional. Temas: Segurança e compliance, Automação,
Capacidade/performance, Lifecycle de hardware, Observabilidade,
Processo/documentação. Tipos: Projeto, Melhoria, Correção de risco,
Obrigação regulatória. Máximo 1 etiqueta de cada camada por card.

KANBAN: colunas Ideias/Problemas → Refinando → Pronto pra Big Room →
Fazendo → Validando → Feito. Arrastar no desktop, setas no celular.
Card inteiro clicável, botão explícito "Abrir e tratar →", título com
cara de link. Filtros por pilar/tema/tipo/squad/mês, busca por texto e
ID, ordenação por nota. Contadores: importadas, ativas, consolidadas,
total rastreável.

CARD: título, problema, resultado esperado mensurável, menor
entrega/escopo do Q1, pilar, tema, tipo, tamanho P/M/G, mês alvo
(jan/fev/mar), notas Impacto/Urgência/Esforço 1–5 com nota calculada
I×U/E e justificativa, squad responsável (Produtos/Serviços/A definir),
responsável por tocar (opcional), origem/autor da ideia, dependência
(de quem/o quê/pra quando/plano B ou "sem dependência"), riscos (ou
"sem riscos conhecidos"), decisão pendente (ou "sem decisão pendente"),
perguntas abertas, notas. Campos de vários valores com ajuda
"separe por ponto e vírgula (;)" + exemplo, exibidos em chips.

MATURIDADE: selo explícito "Maturidade N/4 · Nome" com pontinhos.
0/4 Ideia crua; 1/4 Problema definido; 2/4 Classificado
(pilar+tema+tipo); 3/4 Refinado (+resultado mensurável, tamanho,
notas); 4/4 Pronto pra Big Room (+menor entrega, mês, squad definida,
dependência tratada, riscos/decisão explicitados). Critérios de pronto
NÃO entram (fase Jira). Campo faltante com borda/fundo âmbar e selo
"Precisa pra avançar"; checklist clicável rola e foca no campo; botão
"Ir para o que falta"; contador de itens; destaque some em tempo real;
aviso ao subir de nível; selo no kanban "Falta N item(ns) pra 4/4".

IMPORTAÇÃO EM LOTE: colar ~50 linhas (título — problema ou só título;
aceitar |, ; e coluna de planilha) com origem/autor e data do lote.
NENHUMA ideia é excluída, nem duplicada: tudo entra em
Ideias/Problemas com ID rastreável (ID-001…), texto original imutável
e origem no detalhe. Aba Duplicadas analisa semelhança e sugere grupos
com %; usuário escolhe o principal e confirma a consolidação; as
demais ficam "Consolidada em ID-XXX", fora do fluxo ativo, com
histórico e desfazer.

REFINAR COM IA: botão por card, habilitado com título OU problema.
Modal com prompt pronto preenchido (dados do card + contexto); sem
problema, a IA infere "Hipótese (a confirmar):" + perguntas abertas;
resposta só em JSON com schema definido; importação colando JSON ou
arquivo, validação com erros claros, antes × depois campo a campo com
checkbox e maturidade antes→depois; nada entra sem decisão do usuário.
Selo "✦ Refinado com IA · data". Copiar prompt copia para a área de
transferência, nunca baixa arquivo (vale para todos os botões copiar).

MODO COLABORATIVO: participantes por nome com cor/iniciais.
"Pegar pra tratar" abre seleção com campo "Digite seu nome" primeiro,
sempre visível e focado, lista de cadastrados como atalho, Enter
confirma; nome novo entra na base automaticamente sem duplicar
(ignorar acento/caixa); último nome sugerido. Selo "Em tratamento por
[nome]" + tempo decorrido; bloqueio se outra pessoa pegou. Liberar
devolve; concluir registra quem tratou e maturidade antes/depois.
Revisor em par ao concluir e no detalhe: mesma seleção, opcional,
outra pessoa. Rodadas com cronômetro, meta e resumo. Votação de 5
votos por pessoa com ranking. Placar de maturidade, participação e
atividade recente. "Resumo pro chefe" em Markdown copiável.

HISTÓRICO: linha do tempo completa por card com data/hora e autor —
criação/importação, pegar/liberar/concluir, revisor, refinamento com
IA (campos aceitos, maturidade antes/depois), edições campo a campo
(de→para), movimentações entre colunas, votos, consolidação/desfazer,
desmembramento. Selo "Refinado por [nome] · data".

PRÉVIA Q1: corte por mês, contagem por pilar e squad, dependências,
decisões pendentes, fronteira do corte, notas de capacidade
(janeiro curto; 20–30% operação/incidente). Copiar/baixar Markdown;
exportar/importar JSON e CSV.

DESMEMBRAMENTO JIRA: seção recolhida no card, sem bloquear
maturidade: Pilar → Épico (título, objetivo, chave/link) → Histórias
(título Como/quero/para ou livre, critérios de aceite separados por
;, estimativa, sprint alvo, chave/link) → Subtasks (título,
responsável/chave opcionais); critérios de pronto moram aqui. Botão
"Desmembrar com IA" (ideal em 4/4): prompt pronto, JSON de volta,
antes × depois por bloco, selo "✦ Desmembrado com IA" e
"Jira: épico · N histórias · M subtasks"; copiar Markdown para criar
no Jira manualmente.

DADOS INICIAIS: 15 cards de exemplo marcados e apagáveis num botão
(10 refinados distribuídos entre os temas, 5 crus que não evoluíram
com motivo) e participantes Edvaldo, Fabiano, Felipe, Catarina.

Entregue funcionando, sem inventar ideias reais do time além dos
exemplos marcados, e teste os fluxos: importar lote com duplicadas,
consolidar/desfazer, refinar com IA a partir de card só com título,
pegar card com nome novo e bloqueio de segunda pessoa, votação até o
limite, campo âmbar levando ao preenchimento e subida para 4/4,
copiar sem baixar arquivo, prévia e desmembramento com IA.
```
