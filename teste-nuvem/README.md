# SIGEP 10 – protótipo de conexão (somente dados fictícios)

A versão publicada em main não foi alterada. Este teste isolado não utiliza o serviço em andamento nem o histórico real.

1. Na conta Google do batalhão, crie uma pasta exclusiva cujo nome comece com TESTE, por exemplo TESTE SIGEP 10.
2. Crie um novo projeto independente em script.google.com. Não substitua o código da versão 9.4.
3. Copie o conteúdo de Code.gs deste diretório. Em Configurações do projeto > Propriedades do script, adicione SIGEP_TEST_FOLDER_ID com o ID da pasta de teste (parte da URL após /folders/).
4. Execute verificarPastaTeste e autorize a conta proprietária, se solicitado. A função não cria arquivos.
5. Publique o projeto de teste como aplicativo da Web, Executar como Eu; acesso Qualquer pessoa. O endpoint só lê e grava os marcadores fixos A, B, C em um arquivo dedicado; não aceita registros operacionais. Não compartilhe a URL além dos testes.
6. Abra index.html deste diretório em um servidor HTTP estático de teste (por exemplo, python -m http.server 8000 na pasta do arquivo). Acesse http://localhost:8000. Informe a URL /exec exclusiva do teste. Grave A, leia em outro navegador, depois grave B e confirme o conteúdo no Drive. Se houver CORS ou redirecionamento, não utilize no-cors como confirmação; será necessário um gateway de servidor.
7. Arquive a implantação de teste após validar.

## Próxima etapa
Revisar o código do Apps Script 9.4 e projetar um gateway autenticado ou restrito à rede institucional, sem exigir login Google individual. Adicionar revisão de estado para detectar conflitos, filas locais, confirmação de gravação, backups, encerramento idempotente e testes de perda de conexão. Só então integrar com a interface existente, sem desativar indiscriminadamente a política de segurança. Nenhum segredo deve ser colocado no GitHub público.

O protótipo não foi executado de ponta a ponta e não está publicado. Não inserir dados policiais reais.
