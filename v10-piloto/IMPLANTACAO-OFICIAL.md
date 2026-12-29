# SIGEP 11 — implantação oficial (não ativada)

A versão preserva a busca mensal, sete últimos serviços, cache e backups. Não utilizar o Apps Script do piloto nem o segredo antigo. Não mover dados fictícios para a raiz oficial.

## 1. Cloudflare Access
No painel Workers & Pages > sigep-5bpm > Access, proteger All traffic e autorizar somente e-mails individuais aprovados pelo BPM. Alternativamente, Domains > workers.dev > Enable Cloudflare Access. Registrar domínio de equipe (https://...cloudflareaccess.com) e Application Audience (AUD) em Zero Trust. Não permitir Everyone nem Bypass. Confirmar que o endereço exige autenticação em janela anônima. O login por e-mail é externo ao SIGEP; não requer senha própria do sistema. Uso institucional depende de autorização e políticas locais.

## 2. Apps Script separado
Criar projeto SIGEP 11 OFICIAL na conta do BPM. Copiar Code.gs e manifesto appsscript.json desta branch. Em propriedades, definir SIGEP_OWNER_EMAIL (conta do BPM), SIGEP_OFFICIAL_ROOT_ID (ID da pasta oficial conferida), SIGEP_OFFICIAL_GATEWAY_SECRET (novo valor aleatório de 64 caracteres hexadecimais), SIGEP_OFFICIAL_ENABLED = NAO. Gerar o segredo localmente com node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))". Nunca enviar o segredo em chat, GitHub, e-mail ou print. Usar o mesmo valor somente nas propriedades do projeto e no secret do Worker. Executar configurarSIGEP e conferirEstruturaOficialSIGEP; verificar se há dados anteriores. Não iniciar um serviço sobre dados desconhecidos. Se necessário, migrarHistoricoMensalSIGEP após cópia e janela de manutenção. Executar reconstruirRecentesSIGEP, ativarBackupDiarioSIGEP e conferirEstruturaOficialSIGEP. Implantar como app Web, executar como proprietário, acesso Qualquer pessoa (o endpoint só aceita HMAC oficial e mantém bloqueio por propriedade). Guardar a URL /exec do novo projeto.

## 3. Configurar Worker e publicar, mantendo bloqueio
No PowerShell:
```powershell
cd "$env:USERPROFILE\sigep-5bpm\v10-piloto"
git fetch origin v11-oficial
if ($LASTEXITCODE -ne 0) { throw "Falha Git" }
git switch --detach FETCH_HEAD
if ($LASTEXITCODE -ne 0) { throw "Falha Git" }
node arquivo-mensal.test.mjs
if ($LASTEXITCODE -ne 0) { throw "Falha arquivo mensal" }
node --test worker-cloudflare.test.mjs
if ($LASTEXITCODE -ne 0) { throw "Falha seguranca" }
node build.mjs
if ($LASTEXITCODE -ne 0) { throw "Falha build" }
```
No painel do Worker configurar SIGEP_OFFICIAL_SCRIPT_URL (novo /exec), SIGEP_OFFICIAL_GATEWAY_SECRET (Secret, novo valor), SIGEP_ACCESS_TEAM_DOMAIN, SIGEP_ACCESS_AUD, SIGEP_OFFICIAL_EMAILS (lista individual separada por vírgulas), SIGEP_OFFICIAL_ENABLED = NAO. A implantação em produção substituirá o piloto no mesmo endereço; fazer em janela de manutenção. Não utilizar gateway.mjs legado nem testar-online.mjs legado contra a pasta oficial.

Depois de configuração e testes aprovados, executar npx.cmd --yes wrangler@4 deploy. Confirmar que o novo Worker não permite acesso anônimo e que o modo desabilitado bloqueia interface/API. Não habilitar antes de confirmação de Access e aprovação institucional. Para ativar, configurar SIGEP_OFFICIAL_ENABLED = SIM no projeto Apps Script e Worker, conferir a implantação e testar identidade autorizada e não autorizada. Verificar recuperação de rascunho, encerramento, Word, sete recentes e backups com procedimentos de teste aprovados e sem misturar dados fictícios aos reais. Não presumir aprovação operacional só por testes simulados. O piloto anterior deve permanecer separado e seus endpoints antigos desativados quando não necessários. Não reaproveitar segredos nem autorizações anônimas de projetos antigos.

## Limitações
Testes locais e simulados não comprovam a implantação real, acesso de usuários, segurança institucional ou restauração integral. O cache é temporário; o Drive é a fonte permanente. As sessões de operadores usam espaços locais distintos; use dispositivos autorizados e bloqueie a sessão ao sair. Backups e Word anteriores não devem ser apagados.
