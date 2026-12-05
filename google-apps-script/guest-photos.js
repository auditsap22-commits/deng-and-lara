/**
 * Guest Photo Wall — Google Apps Script backend
 * Guests upload photos during the event; they are saved to Google Drive, logged in a sheet,
 * and shown on the website's "Guest Photo Wall" section.
 *
 * SETUP (once):
 * 1. Open the Google Sheet that should log the uploads (your wedding sheet is fine)
 *    → Extensions → Apps Script.
 * 2. Create a file (e.g. "GuestPhotos.gs"), paste this whole file, Save.
 * 3. Choose the function `setup` in the toolbar → Run → approve the permissions.
 *    It creates the "GuestPhotos" tab, a "Guest Photo Wall" Drive folder and an upload secret.
 *    Open the Execution log and copy the SECRET it prints.
 * 4. Deploy → New deployment → type "Web app" → Execute as: Me, Who has access: Anyone → Deploy.
 *    Copy the Web app URL.
 * 5. Website:
 *      content/site.ts → googleAPI.guestPhotos = the Web app URL
 *      Environment variable (Vercel → Settings → Environment Variables, and .env.local):
 *        GUEST_PHOTOS_SECRET = the secret from step 3
 *    Redeploy the website.
 *
 * After editing this file later: Deploy → Manage deployments → ✎ edit → Version: New version → Deploy
 * (the URL stays the same).
 *
 * MODERATION
 * - AUTO_PUBLISH = true  → photos appear on the page right away (best during the event).
 * - AUTO_PUBLISH = false → new photos are "pending" until you change Status to "shown".
 * - To remove a photo from the page, change its Status in the "GuestPhotos" tab to "hidden"
 *   (or "deleted" to also move the file to the Drive trash — it becomes "trashed" once done).
 */

/* ───────── settings ───────── */

const AUTO_PUBLISH = true;
const SHEET_NAME = 'GuestPhotos';
const HEADERS = ['ID', 'Guest', 'Caption', 'Status', 'UploadedAt', 'FileName', 'MimeType', 'Size', 'URL'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
const MAX_BYTES = 8 * 1024 * 1024;   // 8 MB per photo (the website compresses before upload)
const LIST_LIMIT = 300;              // newest photos returned to the website

/* ───────── setup ───────── */

function setup() {
  sheet_();
  folder_();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('UPLOAD_SECRET')) {
    props.setProperty('UPLOAD_SECRET', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  }
  Logger.log('SECRET (put this in GUEST_PHOTOS_SECRET): ' + props.getProperty('UPLOAD_SECRET'));
  Logger.log('Photo folder: ' + folder_().getUrl());
  Logger.log('Log tab: ' + SHEET_NAME);
}

/** Prints the secret again if you lose it. */
function showSecret() {
  Logger.log('SECRET: ' + PropertiesService.getScriptProperties().getProperty('UPLOAD_SECRET'));
}

/** Makes a new secret (then update GUEST_PHOTOS_SECRET on the website). */
function rotateSecret() {
  PropertiesService.getScriptProperties().deleteProperty('UPLOAD_SECRET');
  setup();
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#f3f3f3');
    sh.setFrozenRows(1);
    // Status dropdown for easy moderation
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(['shown', 'pending', 'hidden', 'deleted', 'trashed'], true).setAllowInvalid(false).build();
    sh.getRange(2, 4, sh.getMaxRows() - 1, 1).setDataValidation(rule);
  }
  return sh;
}

function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('GUEST_PHOTO_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (err) { /* recreate below */ } }
  const folder = DriveApp.createFolder('Guest Photo Wall — ' + SpreadsheetApp.getActiveSpreadsheet().getName());
  props.setProperty('GUEST_PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

/* ───────── HTTP ───────── */

function doGet() {
  return json_({ ok: true, message: 'Guest Photo Wall backend is running. Use POST with your secret.' });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'Invalid JSON' }); }
  if (!checkSecret_(d.secret)) return json_({ error: 'Unauthorized' });

  const action = d.action || 'list';
  try {
    if (action === 'list') return json_(list_());
    if (action === 'upload' || action === 'setStatus') {
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        return json_(action === 'upload' ? upload_(d) : setStatus_(d));
      } finally {
        lock.releaseLock();
      }
    }
    return json_({ error: 'Unknown action: ' + action });
  } catch (err) {
    return json_({ error: String(err && err.message ? err.message : err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function checkSecret_(s) {
  const real = PropertiesService.getScriptProperties().getProperty('UPLOAD_SECRET');
  return Boolean(real) && typeof s === 'string' && s.length === real.length && s === real;
}

/* ───────── helpers ───────── */

function str_(v) { return v == null ? '' : String(v).trim(); }

/** Text for a cell: blocks formula injection. */
function cell_(v, max) {
  let s = str_(v);
  if (max) s = s.slice(0, max);
  if (/^[=+\-@]/.test(s)) return "'" + s;
  return s;
}

function imageUrl_(id) { return 'https://lh3.googleusercontent.com/d/' + id; }

/* ───────── actions ───────── */

function upload_(d) {
  const mimeType = str_(d.mimeType).toLowerCase();
  if (IMAGE_TYPES.indexOf(mimeType) === -1) throw new Error('Only photos are allowed');
  if (!d.data || typeof d.data !== 'string') throw new Error('No photo data');

  const bytes = Utilities.base64Decode(d.data);
  if (bytes.length > MAX_BYTES) throw new Error('Photo is too large');

  const guest = str_(d.guest).slice(0, 60) || 'Guest';
  const caption = str_(d.caption).slice(0, 200);
  const ext = (mimeType.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
  const fileName = (guest + ' — ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmmss') + '.' + ext)
    .replace(/[\\/:*?"<>|]/g, '').slice(0, 150);

  const file = folder_().createFile(Utilities.newBlob(bytes, mimeType, fileName));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  if (caption) file.setDescription(caption);

  const status = AUTO_PUBLISH ? 'shown' : 'pending';
  const id = file.getId();
  sheet_().appendRow([id, cell_(guest), cell_(caption), status, new Date(), fileName, mimeType, bytes.length, imageUrl_(id)]);

  return { ok: true, id: id, status: status, url: imageUrl_(id) };
}

function list_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return { ok: true, photos: [] };

  const rows = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  const out = [];
  for (let i = rows.length - 1; i >= 0 && out.length < LIST_LIMIT; i--) {
    const r = rows[i];
    const id = str_(r[0]);
    const status = str_(r[3]).toLowerCase();
    if (!id) continue;
    if (status === 'deleted') { trash_(id); sh.getRange(i + 2, 4).setValue('trashed'); continue; }
    if (status !== 'shown') continue;
    out.push({
      id: id,
      guest: str_(r[1]) || 'Guest',
      caption: str_(r[2]),
      uploadedAt: r[4] instanceof Date ? r[4].toISOString() : str_(r[4]),
      url: imageUrl_(id),
    });
  }
  return { ok: true, photos: out };
}

/** Optional: change a photo's status from your own dashboard. */
function setStatus_(d) {
  const id = str_(d.id);
  const status = str_(d.status).toLowerCase();
  if (['shown', 'pending', 'hidden', 'deleted'].indexOf(status) === -1) throw new Error('Invalid status');
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) throw new Error('Not found');
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (str_(ids[i][0]) === id) {
      sh.getRange(i + 2, 4).setValue(status);
      if (status === 'deleted') { trash_(id); sh.getRange(i + 2, 4).setValue('trashed'); }
      return { ok: true };
    }
  }
  throw new Error('Not found');
}

function trash_(id) {
  try {
    const f = DriveApp.getFileById(id);
    if (!f.isTrashed()) f.setTrashed(true);
  } catch (err) { /* already gone */ }
}
