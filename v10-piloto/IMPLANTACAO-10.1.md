# SIGEP 10.1 – histórico mensal (candidata, ainda não publicada)

Esta branch mantém o piloto isolado. Não contém credenciais, identificadores de pastas oficiais ou dados de serviço.

## O que muda
- Estado sincronizado: turno atual, rascunhos e último encerramento. Protocolo archiveVersion=2.
- Histórico: 02 – Histórico de serviços encerrados / AAAA / MM / ID.json e indice.json.
- Word: 03 – Partes Diárias – Word / AAAA / MM / documento.docx.
- Backup: cópia de cada registro histórico em 04 – Backups de segurança / Historico / AAAA / MM; backup diário do estado compacto. Os backups antigos não são apagados.
- Busca por mês, número/ano, nome, matrícula ou data, sem distinção de acentos; 25 itens por página. O registro integral é carregado apenas ao consultar ou exportar.
- O estado é gravado antes do índice; uma operação interrompida repara o último arquivo/índice antes de avançar. Não há exclusão automática.
- A migração guarda a cópia integral prévia e preserva arquivos legados. Só migra os registros presentes no snapshot anterior; arquivos órfãos exigem conferência administrativa. Não há ferramenta de restauração completa de arquivos antigos nesta versão.

## Testar em ambiente simulado (sem chamadas ao Drive)
Na pasta v10-piloto: 
```
node arquivo-mensal.test.mjs
node --test gateway.test.mjs worker-cloudflare.test.mjs
node build.mjs
```
O teste mensal usa funções reais de Code.gs e Drive simulado em memória. A interface ainda requer verificação em navegador real, incluindo Word e PDF.

## Implantação do piloto
1. Assegure que não haja serviços em andamento e que todas as sessões antigas estejam sincronizadas e fechadas. Guarde a versão anterior do Apps Script e confirme o backup. Não altere a pasta oficial.
2. Substitua Code.gs **somente** no projeto SIGEP 10 PILOTO pelo Code.gs desta branch. Mantenha as propriedades e o manifesto. Salve; execute migrarHistoricoMensalSIGEP pelo editor com a conta proprietária. Confirme o resultado. O arquivo anterior permanece em pre-migracao-rREVISAO.json. A função é idempotente.
3. Atualize a implantação existente do Apps Script para nova versão (mesma URL). Clientes antigos não poderão gravar o protocolo mensal. Não use a auditoria antiga para contar todos os históricos: ela lia apenas a lista embutida.
4. Execute os testes e build acima. Publique a interface e o Worker correspondentes desta branch. Preserve a configuração/segredo já existente. Não publique a pasta oficial em um gateway público.
5. Abra em navegador novo com dados fictícios. Encerre um turno, confira as três pastas (histórico mensal, Word mensal, cópia de histórico) e a busca, repita em outro mês. Confira reconexão e concorrência. Verifique a primeira execução agendada.
6. Em caso de falha, interrompa novas gravações; preserve arquivos de estado, backups e histórico. A reversão exige reconciliar todas as revisões posteriores à migração, não restaurar cegamente a cópia antiga.

## Versão oficial
A estrutura oficial deve permanecer separada da pasta experimental. Não copiar registros fictícios para a oficial nem apontar a implantação anônima para ela. A proteção de acesso dos operadores, autorização institucional e migração verificada são pré-condições do corte. O HMAC do Worker para o Apps Script não autentica o visitante. O código desta branch continua exigindo a raiz TESTE SIGEP 10; não altere essa proteção apenas para renomear a pasta. Não há implantação oficial realizada por esta branch.
