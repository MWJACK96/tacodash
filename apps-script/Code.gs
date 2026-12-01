/**
 * TacoDash trip upload
 * Receives each finished drive from TacoDash and saves it in Google Drive
 * under My Drive/TacoDash/inbox.
 *
 * Setup:
 * 1. Go to script.google.com, click New project, paste this whole file.
 * 2. Change UPLOAD_KEY below to your own private key (same key goes in TacoDash).
 * 3. Deploy > New deployment > type: Web app.
 *    Execute as: Me. Who has access: Anyone. Click Deploy and approve access.
 * 4. Copy the Web app URL (ends in /exec) into TacoDash > Setup > Trip upload.
 */
const UPLOAD_KEY = 'CHANGE_ME';
const FOLDER_PATH = ['TacoDash', 'inbox'];

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.key !== UPLOAD_KEY) return reply({ ok: false, error: 'wrong key' });
    const folder = getFolder();
    const name = String(body.filename || ('tacodash-drive-' + Date.now())).replace(/[^\w.-]/g, '_');
    if (folder.getFilesByName(name + '.csv').hasNext()) return reply({ ok: true, duplicate: true, name: name });
    folder.createFile(name + '.csv', body.csv || '', MimeType.CSV);
    if (body.summary) folder.createFile(name + '-summary.txt', body.summary, MimeType.PLAIN_TEXT);
    if (body.meta) folder.createFile(name + '.json', JSON.stringify(body.meta, null, 1), MimeType.PLAIN_TEXT);
    return reply({ ok: true, name: name });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function doGet() {
  return reply({ ok: true, service: 'tacodash trip upload' });
}

function getFolder() {
  let folder = DriveApp.getRootFolder();
  FOLDER_PATH.forEach(function (n) {
    const it = folder.getFoldersByName(n);
    folder = it.hasNext() ? it.next() : folder.createFolder(n);
  });
  return folder;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
