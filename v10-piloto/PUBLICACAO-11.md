# SIGEP 11.0 — publicação direta da prévia aprovada

Esta branch parte do commit 2f68d7e28a41c299f9463ac054278a885a02ad2d, mantendo a interface revisada. Destina-se ao ambiente público de demonstração, somente dados fictícios; não acessa a raiz oficial de dados reais. Não modifica a branch v11-oficial. A chave de armazenamento local, a URL e as variáveis do piloto permanecem as mesmas. Não requer novo cadastro de segredo.

## Publicação
1. Encerrar as sessões de edição após confirmar o salvamento; preservar o código anterior e os backups. Não encerrar serviço apenas para publicar.
2. Na conta bpmcoxim, abrir o projeto Apps Script **SIGEP 10 PILOTO** e substituir apenas Code.gs pelo desta branch. Manter manifesto, propriedades existentes e gatilho de backup. Executar reconstruirRecentesSIGEP pelo editor para conferir/reconstruir o índice a partir dos arquivos mensais existentes. Se houver erro, interromper a publicação, preservar os dados e investigar. Não limpar o estado, nem copiar a pasta oficial. Atualizar a implantação existente selecionando Nova versão, sem mudar a URL.
3. Na pasta local do projeto executar:
```powershell
cd "$env:USERPROFILE\sigep-5bpm\v10-piloto"
git fetch origin v11-publicacao-direta
if ($LASTEXITCODE -ne 0) { throw "Falha ao baixar atualizacao" }
git switch --detach FETCH_HEAD
if ($LASTEXITCODE -ne 0) { throw "Falha na troca de versao" }
node arquivo-mensal.test.mjs
if ($LASTEXITCODE -ne 0) { throw "Falha nos testes mensais" }
node --test gateway.test.mjs worker-cloudflare.test.mjs
if ($LASTEXITCODE -ne 0) { throw "Falha nos testes do gateway" }
node build.mjs
if ($LASTEXITCODE -ne 0) { throw "Falha ao gerar a interface" }
npx.cmd --yes wrangler@4 deploy
if ($LASTEXITCODE -ne 0) { throw "Falha na publicacao" }
```
4. Abrir o endereço existente, Ctrl+F5, conferir Início, horas livres, tabela, sete últimos, filtros, Word/PDF e recuperação do rascunho. Conferir integração em /teste e histórico no ambiente fictício; não criar registros reais. O commit no GitHub não equivale a uma implantação concluída.
5. A publicação não importa os 10 serviços fictícios da prévia offline. Os arquivos no Drive permanecem; se houver menos de sete serviços encerrados, aparecem somente os existentes.

## Verificação
17 testes de lógica do servidor passaram em simulação. A interface da prévia foi validada anteriormente; testes do Worker, build e integração real deverão ser executados na implantação. A mudança não foi publicada pelo ChatGPT na Cloudflare nem no Apps Script.