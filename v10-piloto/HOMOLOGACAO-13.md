# SIGEP 13.3 — homologação isolada

**Não publicar na produção. Não usar dados reais.** Branch `v13-acesso-seguro`, diretório `v10-piloto`. As etapas abaixo são para um NOVO Apps Script e o Worker `sigep-5bpm-v13`.

## 1. Apps Script
Na conta institucional do BPM, criar projeto independente **SIGEP 13 HOMOLOGAÇÃO** em https://script.google.com/. Copiar integralmente Code.gs e appsscript.json desta branch; habilitar a visualização do manifesto e conferir serviço avançado Drive v3.

Em Configurações do projeto > Propriedades do script:
- SIGEP_OWNER_EMAIL: e-mail institucional proprietário.
- SIGEP_TEST_FOLDER_ID: ID da pasta privada TESTE SIGEP 13 criada no Drive institucional (consultar o Drive; não registrar IDs privados neste repositório).
- SIGEP_GATEWAY_SECRET: novo segredo aleatório de 64 caracteres hexadecimais, exclusivo da homologação.

Gerar cada segredo independente em terminal de confiança: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Não incluir segredos em commits, prints, conversas ou código. Executar configurarSIGEP e testarSIGEP no editor. Conferir as quatro pastas e autorização da conta proprietária. Executar ativarBackupsSIGEP12 apenas neste projeto. Implantar > Nova implantação > Aplicativo da Web > Executar como Eu > Qualquer pessoa. O endpoint exige autenticação HMAC para operações; GET não retorna dados. Copiar apenas a URL /exec.

## 2. Cloudflare
Usar exclusivamente o Worker **sigep-5bpm-v13**, nunca o Worker operacional. No diretório v10-piloto, com Git e Node 20+:
```powershell
node arquivo-mensal.test.mjs
node --test gateway.test.mjs worker-cloudflare.test.mjs
node build.mjs
```
Interromper se qualquer teste falhar. Configurar os quatro valores na área de secrets do Worker de homologação:
- SIGEP_SCRIPT_URL: URL /exec do NOVO Apps Script.
- SIGEP_GATEWAY_SECRET: mesmo segredo do Apps Script de homologação.
- SIGEP_SESSION_SECRET: outro segredo aleatório de 64 caracteres hexadecimais.
- SIGEP_ACCESS_PASSWORD: senha de homologação (6 a 256 caracteres), distinta da produção. Senhas curtas sem limitação de tentativas são inadequadas para dados reais; exigir revisão de segurança e senha forte antes de produção.

O arquivo wrangler.json identifica somente o Worker de homologação. Conferir nome, conta Cloudflare, endpoint e pasta antes de executar `npx.cmd --yes wrangler@4 deploy`. A interface esperada é https://sigep-5bpm-v13.bpmcoxim.workers.dev/. Só considerar disponível após testar.

## 3. Validação
Acessar com senha, abrir /teste, conferir o estado e cadastrar apenas registros fictícios. Usar dois navegadores independentes. Testar assunção, 1º/2º/24h, mudança de data, encerramento, PDF e recuperação, histórico, retificação, cancelamento, chaves, sincronização após perda de rede e backups. Conferir dados nas pastas de teste. Simulação P3 não envia e-mail real. A assinatura digital é validada externamente; a interface não verifica criptograficamente assinatura.

Os scripts testar-online.mjs e verificar-acesso.mjs apontam exclusivamente à homologação e exigem SIGEP_HOMOLOGAR=SIM e SIGEP_TEST_PASSWORD em ambiente local. Utilizam Playwright (dependência local) e Chrome. O teste de escrita requer um rascunho fictício já sincronizado, ambiente exclusivo e espera até 12 minutos pela sincronização. Remover a variável de senha ao terminar. Nunca executar sobre produção.

Cartilha e pré-cadastro de frota exigem arquivos privados na raiz de homologação e as respectivas propriedades; não copiar dados operacionais reais para testes. Nenhum envio real ou publicação definitiva deve ocorrer sem aprovação, validação e revisão de segurança. Os testes simulados não substituem Drive/Apps Script/Cloudflare reais.
