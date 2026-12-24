/**
 * AKI Reader V43.0 TRUSTWORTHY COMPLETE — Optional Zero-Cost Google Apps Script Progress Relay (Sync V3)
 * ======================================================================================================
 * Fixes from V42 Audit:
 *   1. Wraps read-modify-write inside LockService.getScriptLock().waitLock(15000) to prevent concurrent write loss.
 *   2. Accepts `Content-Type: text/plain;charset=utf-8` (no CORS preflight!) so Chrome/Safari PWA POSTs succeed cleanly.
 *   3. Sync V3 LWW-Map CRDT with 90-day tombstones (`deleted: true, deleted_at`) and NO 100-item truncation cap.
 */

const FOLDER_ROOT = "AKI_Reader_Cloud";
const FOLDER_SYNC = "sync";
const PROGRESS_FILE = "progress_latest.json";
const TOMBSTONE_TTL_MS = 90 * 24 * 3600 * 1000;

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
  const initial = JSON.stringify({ schema: "aki.drive.progress.v3", revision: 0, updated_at: new Date().toISOString(), books: {} }, null, 2);
  return syncDir.createFile(PROGRESS_FILE, initial, MimeType.PLAIN_TEXT);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function mergeLwwListsV3_(localArr, remoteArr) {
  const now = Date.now();
  const byId = {};
  [localArr || [], remoteArr || []].forEach(function (arr) {
    arr.forEach(function (it) {
      if (!it || !it.id) return;
      const prev = byId[it.id];
      const curTs = Date.parse(it.updated_at || it.deleted_at || it.created_at || "") || 0;
      const prevTs = prev ? (Date.parse(prev.updated_at || prev.deleted_at || prev.created_at || "") || 0) : -1;
      const curRev = Number(it.revision || 0);
      const prevRev = prev ? Number(prev.revision || 0) : -1;
      if (!prev || curTs > prevTs || (curTs === prevTs && (curRev > prevRev || (curRev === prevRev && it.deleted && !prev.deleted)))) {
        byId[it.id] = Object.assign({}, it);
      }
    });
  });
  const out = [];
  Object.keys(byId).forEach(function (k) {
    const v = byId[k];
    if (v.deleted) {
      const delTs = Date.parse(v.deleted_at || v.updated_at || "") || 0;
      if (delTs > 0 && now - delTs > TOMBSTONE_TTL_MS) return;
    }
    out.push(v);
  });
  out.sort(function (a, b) {
    return (Date.parse(b.updated_at || b.deleted_at || b.created_at || "") || 0) - (Date.parse(a.updated_at || a.deleted_at || a.created_at || "") || 0);
  });
  return out;
}

function doGet(e) {
  const sec = (e && e.parameter && e.parameter.secret) || "";
  if (!verifySecret_(sec)) {
    return jsonResponse_({ ok: false, error: "unauthorized" });
  }
  const f = ensureSyncFile_();
  let parsed = { schema: "aki.drive.progress.v3", revision: 0, books: {} };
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

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonResponse_({ ok: false, error: "relay_busy_retry" });
  }
  try {
    const f = ensureSyncFile_();
    let remote = { schema: "aki.drive.progress.v3", revision: 0, books: {} };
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
      newer.revision = Math.max(Number(loc.revision || 0), Number(rem.revision || 0)) + 1;
      if (Number(loc.chapter_number) === Number(rem.chapter_number) && !newer.explicit_seek_back) {
        newer.current_sec = Math.max(Number(loc.current_sec || 0), Number(rem.current_sec || 0));
      }
      ["bookmarks", "annotations", "fidelity_ratings"].forEach(function (fld) {
        const ml = mergeLwwListsV3_(loc[fld], rem[fld]);
        if (ml.length) newer[fld] = ml;
      });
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

    const lp = incoming.preferences || {};
    const rp = remote.preferences || {};
    const prefs = (Date.parse(rp.updated_at || "") || 0) > (Date.parse(lp.updated_at || "") || 0) ? rp : lp;
    const vRatings = mergeLwwListsV3_(incoming.voice_ratings, remote.voice_ratings);
    const out = {
      schema: "aki.drive.progress.v3",
      revision: Math.max(Number(incoming.revision || 0), Number(remote.revision || 0)) + 1,
      updated_at: new Date().toISOString(),
      last_book_id: incoming.last_book_id || remote.last_book_id || "",
      preferences: prefs,
      books: mergedBooks
    };
    if (vRatings.length) out.voice_ratings = vRatings;
    f.setContent(JSON.stringify(out, null, 2));
    return jsonResponse_({ ok: true, progress: out });
  } finally {
    lock.releaseLock();
  }
}
