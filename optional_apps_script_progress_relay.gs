/**
 * AKI Reader V38.0 UNIFIED — Optional Zero-Cost Google Apps Script Progress Relay
 * ==============================================================================
 * Why? Google OAuth apps in "Testing" mode expire refresh tokens after 7 days.
 * Deploying this tiny personal Web App under your own Google account keeps
 * 3-device progress sync (PC · Chrome iPhone · Tablet Android) running forever
 * with $0 cost, isolated strictly inside `AKI_Reader_Cloud/sync/progress_latest.json`.
 *
 * Setup (2 minutes):
 *   1. Open https://script.google.com -> New Project -> paste this file.
 *   2. Set Script Property `AKI_RELAY_SECRET` to a strong personal passphrase.
 *   3. Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone.
 *   4. Paste the Web App URL + your secret into AKI Cloud PWA Settings.
 */

const FOLDER_ROOT = "AKI_Reader_Cloud";
const FOLDER_SYNC = "sync";
const PROGRESS_FILE = "progress_latest.json";

function getSecret_() {
  return PropertiesService.getScriptProperties().getProperty("AKI_RELAY_SECRET") || "";
}

function verifySecret_(reqSecret) {
  const expected = getSecret_();
  return Boolean(expected && reqSecret && String(reqSecret) === String(expected));
}

function ensureSyncFile_() {
  const rootIter = DriveApp.getFoldersByName(FOLDER_ROOT);
  const root = rootIter.hasNext() ? rootIter.next() : DriveApp.createFolder(FOLDER_ROOT);
  const syncIter = root.getFoldersByName(FOLDER_SYNC);
  const syncDir = syncIter.hasNext() ? syncIter.next() : root.createFolder(FOLDER_SYNC);
  const fileIter = syncDir.getFilesByName(PROGRESS_FILE);
  if (fileIter.hasNext()) return fileIter.next();
  const initial = JSON.stringify({ schema: "aki.drive.progress.v1", updated_at: new Date().toISOString(), books: {} }, null, 2);
  return syncDir.createFile(PROGRESS_FILE, initial, MimeType.PLAIN_TEXT);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const sec = (e && e.parameter && e.parameter.secret) || "";
  if (!verifySecret_(sec)) {
    return jsonResponse_({ ok: false, error: "unauthorized" });
  }
  const f = ensureSyncFile_();
  let parsed = { schema: "aki.drive.progress.v1", books: {} };
  try {
    parsed = JSON.parse(f.getBlob().getDataAsString("UTF-8"));
  } catch (_) {}
  return jsonResponse_({ ok: true, progress: parsed });
}

function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (_) {
    return jsonResponse_({ ok: false, error: "invalid_json" });
  }
  if (!verifySecret_(body.secret)) {
    return jsonResponse_({ ok: false, error: "unauthorized" });
  }
  const f = ensureSyncFile_();
  let remote = { schema: "aki.drive.progress.v1", books: {} };
  try {
    remote = JSON.parse(f.getBlob().getDataAsString("UTF-8"));
  } catch (_) {}

  const incoming = body.progress || {};
  const mergedBooks = Object.assign({}, remote.books || {});
  const inBooks = incoming.books || {};

  Object.keys(inBooks).forEach(function (bid) {
    const loc = inBooks[bid];
    const rem = mergedBooks[bid];
    if (!rem) {
      mergedBooks[bid] = loc;
      return;
    }
    const lTs = Date.parse(loc.updated_at || "") || 0;
    const rTs = Date.parse(rem.updated_at || "") || 0;
    const newer = lTs >= rTs ? Object.assign({}, loc) : Object.assign({}, rem);
    const older = lTs >= rTs ? rem : loc;
    if (Number(loc.chapter_number) === Number(rem.chapter_number) && !newer.explicit_seek_back) {
      newer.current_sec = Math.max(Number(loc.current_sec || 0), Number(rem.current_sec || 0));
    }
    if (older.device_name && older.device_name !== newer.device_name) {
      newer.previous_device_checkpoint = {
        device_name: older.device_name,
        chapter_number: Number(older.chapter_number || 0),
        current_sec: Number(older.current_sec || 0),
        updated_at: older.updated_at || ""
      };
    }
    mergedBooks[bid] = newer;
  });

  const out = {
    schema: "aki.drive.progress.v1",
    updated_at: new Date().toISOString(),
    last_book_id: incoming.last_book_id || remote.last_book_id || "",
    books: mergedBooks
  };
  f.setContent(JSON.stringify(out, null, 2));
  return jsonResponse_({ ok: true, progress: out });
}
