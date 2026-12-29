# SIGEP 10.0 — piloto integral GitHub + Drive

**Não publicado. Somente dados fictícios.** O código original das versões 9.2 e 9.4 não foi alterado. A interface preserva as funções originais de passagem, Word, histórico e sincronização; a comunicação agora usa um gateway HTTP e não google.script.run.

## Preparar o Google uma única vez

1. Na conta institucional, criar uma NOVA pasta chamada exatamente TESTE SIGEP 10. Não usar as quatro pastas operacionais.
2. Criar um NOVO projeto independente em script.google.com, chamado SIGEP 10 PILOTO. Copiar Code.gs e appsscript.json deste diretório (mostrar manifesto nas configurações). Não editar a versão 9.4.
3. Em Configurações > Propriedades do script, preencher SIGEP_OWNER_EMAIL com o e-mail institucional, SIGEP_TEST_FOLDER_ID com o ID da pasta de teste e SIGEP_GATEWAY_SECRET com um segredo aleatório de 64 dígitos hexadecimais. Gerar em máquina de confiança com node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))". Não enviar o segredo ao ChatGPT, ao GitHub ou ao navegador.
4. Executar configurarSIGEP no editor; autorizar a conta proprietária. Confirmar que as pastas foram criadas dentro de TESTE SIGEP 10. Executar testarSIGEP apenas no projeto de teste.
5. Implantar como aplicativo da Web, executar como Eu, acesso Qualquer pessoa. O endpoint não retorna dados em GET e exige HMAC para cada operação; não possui interface do Google. Copiar URL /exec desse NOVO projeto.

## Testar a interface

Em computador de desenvolvimento com Git e Node.js 20+:
- git clone -b v10-integracao-nuvem https://github.com/sigep5bpm/sigep-5bpm.git
- cd sigep-5bpm/v10-piloto
- node --test gateway.test.mjs
- node build.mjs

Configure SIGEP_SCRIPT_URL (URL do piloto) e SIGEP_GATEWAY_SECRET (mesmo segredo da propriedade de script) nas variáveis de ambiente do processo Node, fora do repositório. Execute node gateway.mjs e acesse http://localhost:8080. Não publique o segredo. Por padrão o gateway só aceita conexões locais.

O teste em dois navegadores deverá verificar gravação automática, recuperação, conflitos simultâneos, encerramento e arquivamento de Word. Não utilizar o estado real. Backup diário é opcional, ativado no editor do piloto.

## Publicação posterior da interface pelo GitHub Pages

É possível gerar o HTML com SIGEP_GATEWAY_ORIGIN definido como a origem HTTPS de um gateway institucional, e configurar SIGEP_FRONTEND_ORIGIN com a origem exata do site. O gateway deve permanecer atrás de proxy TLS com controle de rede/VPN ou de dispositivo aprovado pela TI, sem exigir login Google individual. CORS não é autorização. Não exponha o gateway na internet sem proteção; uma pessoa com acesso à rede confiável terá acesso ao piloto. O repositório é público: jamais incluir dados, credenciais ou cópias de serviço. Não há infraestrutura externa provisionada neste commit.

## Pendências e limites

Os testes Node simulam a resposta do Google, não substituem a validação real no Apps Script/Drive. Verificar limites de tamanho, concorrência, encerramento interrompido, permissões e armazenamento local antes do uso operacional. O código do piloto está isolado por nome e ID de pasta e não deve ser adaptado para dados reais sem revisão institucional. O endpoint 9.4, se ainda estiver público, permite leitura/escrita anônima: não manter registros reais acessíveis dessa forma. Arquivar a implantação de teste ao concluir.
