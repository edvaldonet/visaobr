# Especificação funcional

## Contexto
- Time de computing, bare-metal e virtualização, ~10 pessoas, sem PO/PM.
- 2 squads: Produtos e Serviços.
- Planejamento Q1/2027; prévia para o chefe nesta semana; Big Room na segunda
  quinzena de janeiro/2027 bate o martelo; depois desmembra no Jira.
- Pilares da Diretoria: Centralidade no cliente · AI First ·
  Aceleração do negócio · Eficiência operacional.
- Temas: Segurança e compliance · Automação · Capacidade/performance ·
  Lifecycle de hardware · Observabilidade · Processo/documentação.
- Tipos: Projeto · Melhoria · Correção de risco · Obrigação regulatória.

## Kanban
Colunas (etapas de refinamento):
Ideias/Problemas → Refinando → Pronto pra Big Room → Fazendo → Validando → Feito.
Arrastar no desktop; setas/botões no celular. Card inteiro clicável;
botão explícito "Abrir e tratar →"; título com cara de link.

## Card
Campos: título, problema, resultado esperado mensurável, menor entrega/escopo Q1,
pilar, tema, tipo, tamanho P/M/G, mês alvo (jan/fev/mar), notas Impacto/Urgência/
Esforço (1–5) e nota calculada I×U/E, squad responsável (Produtos/Serviços/
A definir), responsável por tocar (opcional), origem/autor da ideia,
dependência (de quem / o quê / pra quando / plano B, ou "sem dependência"),
riscos, decisão pendente, perguntas abertas, justificativa das notas, notas livres.
Campos de vários valores: separar por ponto e vírgula (;), com ajuda e exemplo
no formulário e exibição em chips.

## Maturidade (selo no card)
- 0/4 Ideia crua · 1/4 Problema definido · 2/4 Classificado (pilar+tema+tipo) ·
  3/4 Refinado (resultado mensurável + tamanho + notas) ·
  4/4 Pronto pra Big Room (tudo anterior + menor entrega + mês + squad definida +
  dependência tratada + riscos/decisão explicitados ou marcados como nenhum).
- Critérios de pronto NÃO entram: são fase Jira.
- Visual: campo faltante com borda/fundo âmbar e selo "Precisa pra avançar"/
  "Falta pra 4/4"; checklist clicável rola e foca no campo; botão
  "Ir para o que falta"; contador de itens; aviso ao subir de nível;
  selo no kanban "Falta N item(ns) pra 4/4".

## Importação em lote com rastreabilidade
Colar ~50 linhas (título — problema, ou só título; também |, ; e coluna de
planilha), com origem/autor e data do lote. Nenhuma ideia é excluída, nem
duplicada: tudo entra em Ideias/Problemas com ID rastreável (ID-001…),
texto original imutável e origem no detalhe.
Aba Duplicadas: análise de semelhança (título/problema, normalizando
acentos/caixa) sugere grupos com %; usuário escolhe o card principal
(ou título consolidado) e confirma. Consolidadas ficam "Consolidada em ID-XXX",
fora do fluxo ativo, com histórico e desfazer. Contadores:
importadas · ativas · consolidadas · total rastreável.

## Refinar com IA (por card)
Botão habilitado com título OU problema. Gera prompt pronto preenchido com os
dados do card + contexto; sem problema, IA infere hipótese marcada
"Hipótese (a confirmar):" com perguntas abertas. IA responde só JSON
(schema em schemas/refinar-card.schema.json). Importação colando JSON ou
arquivo .json, com antes × depois campo a campo e checkbox; nada entra sem
decisão. Selo "✦ Refinado com IA · data" (e "editado depois" se editado).
Botão copiar copia para a área de transferência (nunca baixa arquivo).

## Modo colaborativo (cockpit do facilitador)
Participantes por nome (cor/iniciais). "Pegar pra tratar" pede o nome
(campo de digitar primeiro, lista como atalho); nome novo entra na base
automaticamente sem duplicar (ignora acento/caixa). Card mostra
"Em tratamento por [nome]" + tempo; bloqueio se outra pessoa pegou.
Ao concluir, escolher revisor em par (opcional, outra pessoa).
Rodadas com cronômetro, meta de cards saindo de 0/4–1/4 e resumo ao encerrar.
Votação: 5 votos por pessoa, ranking para o corte. Placar de maturidade,
participação, atividade recente. "Resumo pro chefe" em Markdown copiável.

## Histórico completo por card
Linha do tempo com data/hora e autor: criação/importação, pegar/liberar/
concluir, revisor, refinamento com IA (campos aceitos, maturidade antes/depois),
edições campo a campo (de→para), movimentações entre colunas, votos,
consolidação/desfazer, desmembramento Jira. Selo "Refinado por [nome] · data".

## Prévia Q1
Corte por mês (jan/fev/mar), contagem por pilar e por squad, dependências,
decisões pendentes, fronteira do corte, notas de capacidade
(janeiro curto; 20–30% da capacidade para operação/incidente).
Copiar/baixar Markdown; exportar/importar JSON e CSV.

## Desmembramento Jira (fase Big Room/depois)
Seção recolhida no card, sem bloquear maturidade:
Pilar → Épico (título, objetivo, chave/link) → Histórias (título Como/quero/para
ou livre, critérios de aceite separados por ;, estimativa, sprint alvo,
chave/link) → Subtasks (título, responsável e chave opcionais).
Critérios de pronto moram aqui. Botão "Desmembrar com IA" (ideal em 4/4):
prompt pronto, JSON de volta (schemas/desmembrar-jira.schema.json),
antes × depois por bloco, selo "✦ Desmembrado com IA" e
"Jira: épico · N histórias · M subtasks". Copiar em Markdown para criar no Jira.

## Dados de exemplo
15 cards de exemplo (10 refinados, 5 crus que não evoluíram), marcados e
apagáveis num botão. Participantes iniciais: Edvaldo, Fabiano, Felipe, Catarina.
