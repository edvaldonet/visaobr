# Prompts de IA

## 1. Triagem em lote das ~50 ideias
Você é meu copiloto de planejamento Q1/2027. Meu time tem 10 pessoas,
trabalha com bare-metal e virtualização, não tem PO/PM e precisa fechar
uma prévia do trimestre nesta semana. A Big Room é na segunda quinzena
de janeiro. Vou colar: (1) os pilares da Diretoria e (2) cerca de 50
ideias cruas. Não invente ideia nova nem dado que eu não dei; quando
faltar informação, marque como "a confirmar".
1. Agrupe duplicadas/parecidas e dê um nome curto ao grupo.
2. Ligue cada grupo a um pilar; sem pilar vai para "fora da prévia".
3. Pontue Impacto/Urgência/Esforço (1–5); nota = I×U/E, justificativa curta.
4. Corte: 3 a 5 entregas grandes do Q1; resto é banco de ideias.
5. Distribua por mês (jan/fev/mar; janeiro curto; 20–30% operação/incidente).
6. Feche com o que fica de fora, decisões da Diretoria e perguntas abertas.
Formato: tabelas curtas, direto, comece pelo corte.

## 2. Refinar card (botão no card)
Contexto fixo: time, squads Produtos/Serviços, pilares, temas, tipos,
maturidade 0/4–4/4 (4/4 = pronto pra Big Room, não pra sprint;
critérios de pronto são fase Jira). Dados atuais do card preenchidos.
Instruções: refinar sem inventar fatos ("a confirmar"); sem problema,
inferir começando com "Hipótese (a confirmar):"; sugerir pilar/tema/tipo,
resultado mensurável, menor entrega, tamanho, mês, notas com justificativa,
dependências (de quem/o quê/pra quando/plano B), riscos, decisão pendente,
perguntas abertas. Valores múltiplos separados por ponto e vírgula (;).
Responder SOMENTE JSON válido no schema schemas/refinar-card.schema.json.

## 3. Desmembrar para o Jira (botão no card 4/4)
A partir do card refinado, propor: épico (título/objetivo), histórias
(Como/quero/para, critérios de aceite separados por ;, estimativa,
sprint alvo), subtasks por história, critérios de pronto e perguntas
abertas. Sem inventar fatos. Responder SOMENTE JSON válido no schema
schemas/desmembrar-jira.schema.json.
