// SIGEP 10 - prova de conceito isolada. NÃO publicar no projeto operacional.
// Configurar SIGEP_TEST_FOLDER_ID nas propriedades deste novo projeto.
const TEST_FILE = 'SIGEP_V10_TESTE_FICTICIO.json';
function result_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function file_() {
  const id = PropertiesService.getScriptProperties().getProperty('SIGEP_TEST_FOLDER_ID');
  if (!id) throw new Error('Pasta de teste não configurada');
  const folder = DriveApp.getFolderById(id);
  if (folder.getName().indexOf('TESTE') !== 0) throw new Error('Use uma pasta exclusiva de TESTE');
  const files = folder.getFilesByName(TEST_FILE);
  if (!files.hasNext()) return {folder:folder,file:null};
  const file = files.next();
  if (files.hasNext()) throw new Error('Arquivo de teste duplicado');
  return {folder:folder,file:file};
}
function doGet() {
  try {
    const x = file_();
    const data = x.file ? JSON.parse(x.file.getBlob().getDataAsString('UTF-8')) : null;
    return result_({ok:true,mode:'ficticio',data:data});
  } catch (e) { return result_({ok:false,mode:'ficticio',error:'Falha na leitura do teste'}); }
}
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const raw = e && e.postData && e.postData.contents;
    if (typeof raw !== 'string' || raw.length > 100) throw new Error('Entrada inválida');
    const body = JSON.parse(raw);
    if (!body || Object.keys(body).length !== 1 || !['A','B','C'].includes(body.marker)) throw new Error('Marcador inválido');
    lock.waitLock(5000);
    const x = file_();
    const data = {marker:body.marker,savedAt:new Date().toISOString()};
    const json = JSON.stringify(data);
    if (x.file) x.file.setContent(json);
    else x.folder.createFile(TEST_FILE,json,MimeType.PLAIN_TEXT);
    return result_({ok:true,mode:'ficticio',data:data});
  } catch (e) { return result_({ok:false,mode:'ficticio',error:'Falha na gravação do teste'}); }
  finally { if (lock.hasLock()) lock.releaseLock(); }
}
// Execute uma vez no editor para autorizar/verificar o Drive sem criar arquivos.
function verificarPastaTeste() { file_(); }
