# Instruções do projeto VisãoBR

## 1. Backup antes de qualquer alteração
Sempre que for alterar o projeto, crie primeiro um backup da versão atual em `backups/` com data e hora no nome:

```bash
cd "/home/edvaldonet/GoogleDrive/_FINANCAS-CURSOS-TRAMPO/BRADESCO/PROJETOS/BIG ROOM"
TS=$(date +%Y-%m-%d_%H-%M-%S)
mkdir -p "backups/$TS"
rsync -a --exclude 'node_modules' --exclude '__pycache__' --exclude 'backups' ./ "backups/$TS/"
```

- Formato da pasta: `backups/AAAA-MM-DD_HH-MM-SS/`.
- O backup inclui código, docs, schemas, figuras e `data/board-snapshot.json` (o banco `data/backlog.db` é local e pode ser recriado pelo seed).
- `backups/` está no `.gitignore` e não deve ser versionado.

## 2. Como iniciar o VisãoBR
```bash
cd "/home/edvaldonet/GoogleDrive/_FINANCAS-CURSOS-TRAMPO/BRADESCO/PROJETOS/BIG ROOM"
~/.venvs/bigroom/bin/python backend/app.py
```
- Acesse em `http://localhost:8000` (ou `http://<IP-da-máquina>:8000` na rede local).
- O FastAPI serve a API e o build estático do frontend (`frontend/dist`) na mesma porta `8000`.
- O banco `data/backlog.db` é criado e populado automaticamente na primeira execução.

### Alternativas
- Outro ambiente Python: `pip install -r backend/requirements.txt` e `python backend/app.py`.
- Desenvolvimento do frontend (hot reload): `cd frontend && npm install && npm run dev` (Vite em `:5173`, proxy `/api` → `:8000`).
- Rebuild do frontend após alterações: `cd frontend && npm run build`.

## 3. Convenções
- Nome do sistema: **VisãoBR**.
- Trimestre do planejamento: selecionável no topo (`Q1` a `Q4` de 2027), persistido em `settings.quarter`. Cada trimestre tem seus próprios cards (coluna `cards.quarter`), com IDs `ID-001…` reiniciando por trimestre; cards, votos, rodadas e atividade são filtrados pelo trimestre ativo.
- Prints de referência ficam em `figuras/`.
- Regras de negócio: `BUSINESS-RULES.md`; modelo de dados: `DATA-MODEL.md`.
