/* AKI Reader V40.0 FINAL FREEZE — Streaming fflate (MIT v0.8.4) + OPFS Low-RAM `.akichap` Unpacker
 * - Streams .akichap in 512 KiB chunks through window.fflate.Unzip (supports both ZIP_STORED & ZIP_DEFLATED)
 * - Writes each extracted entry directly to OPFS (navigator.storage.getDirectory()) to avoid pinning ~25 MB in iPhone/Tablet JS Heap
 * - Falls back cleanly to per-entry Blob if OPFS is restricted (private browsing)
 */
(function () {
  "use strict";

  const decoder = new TextDecoder("utf-8");
  const OPFS_ROOT_FOLDER = "aki_v40_opfs_chapters";
  const OPFS_LRU_STORE_KEY = "aki_v54_opfs_lru_v1";
  const OPFS_BUDGET_MB_KEY = "aki_v54_opfs_budget_mb";
  const DEFAULT_OPFS_BUDGET_MB = 1500;

  function loadLruMeta() {
    try {
      const raw = localStorage.getItem(OPFS_LRU_STORE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  function saveLruMeta(meta) {
    try { localStorage.setItem(OPFS_LRU_STORE_KEY, JSON.stringify(meta || {})); } catch (_) {}
  }
  function touchOpfsLru(cacheKey) {
    const safeKey = sanitizeKey(cacheKey);
    const meta = loadLruMeta();
    const cur = meta[safeKey] || {};
    cur.last_accessed_at = Date.now();
    meta[safeKey] = cur;
    saveLruMeta(meta);
  }
  function setOpfsPinned(cacheKey, pinned) {
    const safeKey = sanitizeKey(cacheKey);
    const meta = loadLruMeta();
    const cur = meta[safeKey] || { last_accessed_at: Date.now() };
    cur.pinned = Boolean(pinned);
    cur.last_accessed_at = Date.now();
    meta[safeKey] = cur;
    saveLruMeta(meta);
    return cur.pinned;
  }
  function isOpfsPinned(cacheKey) {
    const meta = loadLruMeta();
    const cur = meta[sanitizeKey(cacheKey)];
    return Boolean(cur && cur.pinned);
  }
  function getOpfsBudgetMb() {
    try {
      const v = Number(localStorage.getItem(OPFS_BUDGET_MB_KEY) || DEFAULT_OPFS_BUDGET_MB);
      if (Number.isFinite(v) && v >= 200 && v <= 8192) return Math.round(v);
    } catch (_) {}
    return DEFAULT_OPFS_BUDGET_MB;
  }
  function setOpfsBudgetMb(mb) {
    const clamped = Math.max(200, Math.min(8192, Math.round(Number(mb) || DEFAULT_OPFS_BUDGET_MB)));
    try { localStorage.setItem(OPFS_BUDGET_MB_KEY, String(clamped)); } catch (_) {}
    return clamped;
  }
  async function enforceOpfsLruBudget(opts) {
    const o = opts || {};
    const maxBytes = Number(o.maxBytes || (getOpfsBudgetMb() * 1024 * 1024));
    const forceFreeBytes = Math.max(0, Number(o.forceFreeBytes || 0));
    const protectedSet = new Set((o.protectedKeys || []).map((k) => sanitizeKey(k)));
    const list = await listOpfsChapters();
    const meta = loadLruMeta();

    // Only media .akichap entries are eligible for LRU eviction (NEVER evict full books, codex, audition, or pinned!)
    const mediaItems = list.filter((it) => {
      if (it.key.startsWith("book_") || it.key.includes("codex") || it.key.includes("audition") || it.key.includes("pocket")) return false;
      return true;
    });
    let totalBytes = mediaItems.reduce((acc, it) => acc + it.bytes, 0);
    const needFree = Math.max(forceFreeBytes, totalBytes - maxBytes);
    if (needFree <= 0) return { evicted: 0, freedBytes: 0, totalBytes };

    const evictable = mediaItems.filter((it) => {
      if (protectedSet.has(it.key)) return false;
      if (meta[it.key] && meta[it.key].pinned) return false;
      return true;
    });
    // Sort oldest accessed first (LRU)
    evictable.sort((a, b) => {
      const ta = (meta[a.key] && Number(meta[a.key].last_accessed_at)) || 0;
      const tb = (meta[b.key] && Number(meta[b.key].last_accessed_at)) || 0;
      return ta - tb;
    });

    let freedBytes = 0;
    let evicted = 0;
    for (const it of evictable) {
      if (freedBytes >= needFree) break;
      const ok = await deleteOpfsChapter(it.key);
      if (ok) {
        evicted++;
        freedBytes += it.bytes;
        totalBytes = Math.max(0, totalBytes - it.bytes);
        delete meta[it.key];
      }
    }
    if (evicted > 0) saveLruMeta(meta);
    return { evicted, freedBytes, totalBytes };
  }

  function nfcDeep(val) {
    if (typeof val === "string") return val.normalize("NFC");
    if (Array.isArray(val)) return val.map(nfcDeep);
    if (val && typeof val === "object") {
      const out = {};
      for (const k of Object.keys(val)) out[k] = nfcDeep(val[k]);
      return out;
    }
    return val;
  }

  function sanitizeKey(key) {
    return String(key || "ch_default").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 96);
  }

  async function getOpfsChaptersRoot() {
    if (!navigator.storage || typeof navigator.storage.getDirectory !== "function") return null;
    try {
      const root = await navigator.storage.getDirectory();
      return await root.getDirectoryHandle(OPFS_ROOT_FOLDER, { create: true });
    } catch (_) {
      return null;
    }
  }

  function mimeForEntry(name) {
    const low = String(name || "").toLowerCase();
    if (low.endsWith(".m4a") || low.endsWith(".mp4")) return "audio/mp4";
    if (low.endsWith(".opus") || low.endsWith(".ogg")) return "audio/ogg";
    if (low.endsWith(".wav")) return "audio/wav";
    if (low.endsWith(".webp")) return "image/webp";
    if (low.endsWith(".png")) return "image/png";
    if (low.endsWith(".jpg") || low.endsWith(".jpeg")) return "image/jpeg";
    if (low.endsWith(".json")) return "application/json";
    return "application/octet-stream";
  }

  async function openFromOpfs(cacheKey, expectedSha256) {
    const opfsRoot = await getOpfsChaptersRoot();
    if (!opfsRoot) return null;
    const safeKey = sanitizeKey(cacheKey);
    try {
      const chDir = await opfsRoot.getDirectoryHandle(safeKey, { create: false });
      // V43.0: Verify pack_sha256 version so repacked/updated chapters auto-invalidate stale OPFS cache!
      if (expectedSha256) {
        let cachedSha = "";
        try {
          const mf = await (await chDir.getFileHandle("_v43_meta.json", { create: false })).getFile();
          const mj = JSON.parse(await mf.text());
          cachedSha = String(mj.pack_sha256 || "");
        } catch (_) {}
        if (cachedSha !== String(expectedSha256)) {
          try { await opfsRoot.removeEntry(safeKey, { recursive: true }); } catch (_) {}
          return null;
        }
      }
      const metaHandle = await chDir.getFileHandle("chapter.json", { create: false });
      const metaFile = await metaHandle.getFile();
      const chapter = nfcDeep(JSON.parse(await metaFile.text()));
      touchOpfsLru(safeKey);

      let audioBlobUrl = "";
      const audioName = (chapter.audio_file || "audio.m4a").replace(/\//g, "__");
      try {
        const af = await (await chDir.getFileHandle(audioName, { create: false })).getFile();
        if (af.size > 0) audioBlobUrl = URL.createObjectURL(af);
      } catch (_) {}

      const panelUrls = {};
      const depthUrls = {};
      for await (const [fname, handle] of chDir.entries()) {
        if (handle.kind !== "file") continue;
        const origName = fname.replace(/__/g, "/");
        if (origName.startsWith("panels/")) {
          const f = await handle.getFile();
          const url = URL.createObjectURL(f);
          if (origName.includes("_depth.")) {
            depthUrls[origName] = url;
          } else {
            panelUrls[origName] = url;
          }
        }
      }

      const panels = (chapter.panels || []).map((p) => {
        const base = String(p.file || "");
        const depthCandidate = base.replace(/\.(webp|png|jpg)$/i, "_depth.$1");
        return {
          ...p,
          image_url: panelUrls[base] || "",
          depth_url: (p.depth_file && depthUrls[p.depth_file]) || depthUrls[depthCandidate] || ""
        };
      });

      return {
        chapter,
        audioBlobUrl,
        panels,
        storageMode: "opfs_fflate_stream",
        opfsKey: safeKey,
        revokeAll() {
          if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl);
          Object.values(panelUrls).forEach((u) => URL.revokeObjectURL(u));
          Object.values(depthUrls).forEach((u) => URL.revokeObjectURL(u));
        }
      };
    } catch (_) {
      return null;
    }
  }

  async function listOpfsChapters() {
    const opfsRoot = await getOpfsChaptersRoot();
    if (!opfsRoot) return [];
    const list = [];
    try {
      for await (const [name, handle] of opfsRoot.entries()) {
        if (handle.kind !== "directory") continue;
        let bytes = 0;
        let files = 0;
        let packSha256 = "";
        for await (const [fname, fh] of handle.entries()) {
          if (fh.kind === "file") {
            const f = await fh.getFile();
            bytes += f.size;
            files++;
            if (fname === "_v43_meta.json") {
              try { packSha256 = String(JSON.parse(await f.text()).pack_sha256 || ""); } catch (_) {}
            }
          }
        }
        list.push({ key: name, bytes, files, pack_sha256: packSha256 });
      }
    } catch (_) {}
    return list;
  }

  async function deleteOpfsChapter(cacheKey) {
    const opfsRoot = await getOpfsChaptersRoot();
    if (!opfsRoot) return false;
    try {
      await opfsRoot.removeEntry(sanitizeKey(cacheKey), { recursive: true });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function unpackAkiChapStream(source, cacheKey, packSha256, opts) {
    // 1. Fast-path: already extracted to OPFS disk with matching SHA-256?
    if (cacheKey) {
      const existing = await openFromOpfs(cacheKey, packSha256);
      if (existing) return existing;
      // V54.0D [M12]: Proactively enforce OPFS LRU budget before unpacking new media chapter
      try {
        await enforceOpfsLruBudget({ protectedKeys: (opts && opts.protectedKeys) || [cacheKey] });
      } catch (_) {}
    }

    if (!window.fflate || typeof window.fflate.Unzip !== "function") {
      throw new Error("fflate library not loaded");
    }

    const opfsRoot = cacheKey ? await getOpfsChaptersRoot() : null;
    let chDir = null;
    if (opfsRoot) {
      try {
        chDir = await opfsRoot.getDirectoryHandle(sanitizeKey(cacheKey), { create: true });
      } catch (eDir) {
        if (eDir && eDir.name === "QuotaExceededError") {
          try {
            await enforceOpfsLruBudget({ forceFreeBytes: 60 * 1024 * 1024, protectedKeys: (opts && opts.protectedKeys) || [cacheKey] });
            chDir = await opfsRoot.getDirectoryHandle(sanitizeKey(cacheKey), { create: true });
          } catch (_) { chDir = null; }
        } else {
          chDir = null;
        }
      }
    }

    const fallbackBlobs = new Map();
    const writePromises = [];

    const uz = new window.fflate.Unzip();
    uz.register(window.fflate.UnzipPassThrough);
    if (window.fflate.UnzipInflate) uz.register(window.fflate.UnzipInflate);

    uz.onfile = (file) => {
      const entryName = file.name;
      if (!entryName || entryName.endsWith("/")) return;
      const flatName = entryName.replace(/\//g, "__");
      const mime = mimeForEntry(entryName);

      if (chDir) {
        let resolveDone;
        const doneProm = new Promise((res) => { resolveDone = res; });
        writePromises.push(doneProm);

        let writableRef = null;
        let queue = chDir.getFileHandle(flatName, { create: true })
          .then((fh) => fh.createWritable())
          .then((w) => { writableRef = w; })
          .catch(() => { writableRef = null; });

        file.ondata = (err, chunk, final) => {
          if (err) {
            queue = queue.then(() => writableRef && writableRef.close().catch(() => {})).finally(resolveDone);
            return;
          }
          if (chunk && chunk.byteLength > 0) {
            const copy = new Uint8Array(chunk.byteLength);
            copy.set(chunk);
            queue = queue.then(() => writableRef && writableRef.write(copy));
          }
          if (final) {
            queue = queue.then(() => writableRef && writableRef.close()).catch(() => {}).finally(resolveDone);
          }
        };
        file.start();
      } else {
        const parts = [];
        file.ondata = (err, chunk, final) => {
          if (err) return;
          if (chunk && chunk.byteLength > 0) {
            const copy = new Uint8Array(chunk.byteLength);
            copy.set(chunk);
            parts.push(copy);
          }
          if (final) {
            fallbackBlobs.set(entryName, new Blob(parts, { type: mime }));
            parts.length = 0;
          }
        };
        file.start();
      }
    };

    // Feed chunks <= 512 KiB so peak JS heap stays tiny even on 28 MB .akichap files!
    const CHUNK_SIZE = 512 * 1024;
    if (source instanceof Response && source.body && typeof source.body.getReader === "function") {
      const reader = source.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          uz.push(new Uint8Array(0), true);
          break;
        }
        if (value && value.byteLength > 0) {
          uz.push(value, false);
        }
      }
    } else if (source instanceof Blob) {
      let off = 0;
      while (off < source.size) {
        const end = Math.min(source.size, off + CHUNK_SIZE);
        const sliceBuf = await source.slice(off, end).arrayBuffer();
        const isLast = end >= source.size;
        uz.push(new Uint8Array(sliceBuf), isLast);
        off = end;
      }
    } else if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
      const u8 = source instanceof ArrayBuffer ? new Uint8Array(source) : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
      let off = 0;
      while (off < u8.byteLength) {
        const end = Math.min(u8.byteLength, off + CHUNK_SIZE);
        uz.push(u8.subarray(off, end), end >= u8.byteLength);
        off = end;
      }
    } else {
      throw new Error("Unsupported .akichap source type");
    }

    await Promise.all(writePromises);

    if (chDir) {
      if (packSha256) {
        try {
          const mh = await chDir.getFileHandle("_v43_meta.json", { create: true });
          const mw = await mh.createWritable();
          await mw.write(JSON.stringify({ pack_sha256: String(packSha256), updated_at: new Date().toISOString() }));
          await mw.close();
        } catch (_) {}
      }
      const opened = await openFromOpfs(cacheKey, packSha256);
      if (opened) return opened;
    }

    // Fallback Blob path (still streamed via fflate, zero retained archive buffer)
    const metaBlob = fallbackBlobs.get("chapter.json");
    if (!metaBlob) throw new Error(".akichap missing chapter.json");
    const chapter = nfcDeep(JSON.parse(await metaBlob.text()));

    let audioBlobUrl = "";
    const audioBlob = fallbackBlobs.get(chapter.audio_file || "audio.m4a");
    if (audioBlob && audioBlob.size > 0) audioBlobUrl = URL.createObjectURL(audioBlob);

    const panelUrls = {};
    const depthUrls = {};
    for (const [name, blob] of fallbackBlobs.entries()) {
      if (name.startsWith("panels/")) {
        const url = URL.createObjectURL(blob);
        if (name.includes("_depth.")) depthUrls[name] = url;
        else panelUrls[name] = url;
      }
    }
    const panels = (chapter.panels || []).map((p) => {
      const base = String(p.file || "");
      const depthCandidate = base.replace(/\.(webp|png|jpg)$/i, "_depth.$1");
      return {
        ...p,
        image_url: panelUrls[base] || "",
        depth_url: (p.depth_file && depthUrls[p.depth_file]) || depthUrls[depthCandidate] || ""
      };
    });

    return {
      chapter,
      audioBlobUrl,
      panels,
      storageMode: "blob_fflate_stream",
      revokeAll() {
        if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl);
        Object.values(panelUrls).forEach((u) => URL.revokeObjectURL(u));
        Object.values(depthUrls).forEach((u) => URL.revokeObjectURL(u));
      }
    };
  }

  // Backward-compatible synchronous inspector for Cache Health check
  function parseZipStored(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer);
    if (window.fflate && typeof window.fflate.unzipSync === "function") {
      const obj = window.fflate.unzipSync(u8, { filter: (f) => f.name === "chapter.json" });
      const m = new Map();
      for (const k of Object.keys(obj)) m.set(k, obj[k]);
      return m;
    }
    throw new Error("fflate unavailable");
  }

  async function unpackAkiChap(source, cacheKey) {
    return unpackAkiChapStream(source, cacheKey || ("tmp_" + Date.now()));
  }

  // V43.0: Full-Book Text Pack (.akibook) streaming unpacker into OPFS (supports reading ALL 2,950+ chapters offline!)
  const OPFS_BOOKS_FOLDER = "aki_v43_opfs_fullbooks";

  async function getOpfsBooksRoot() {
    if (!navigator.storage || typeof navigator.storage.getDirectory !== "function") return null;
    try {
      const root = await navigator.storage.getDirectory();
      return await root.getDirectoryHandle(OPFS_BOOKS_FOLDER, { create: true });
    } catch (_) { return null; }
  }

  const memBooks = new Map();

  async function unpackAkiBookStream(source, bookId, expectedSha256) {
    if (!window.fflate || typeof window.fflate.Unzip !== "function") {
      throw new Error("fflate library not loaded");
    }
    const safeBook = sanitizeKey("book_" + bookId);
    const booksRoot = await getOpfsBooksRoot();
    let bDir = null;
    if (booksRoot) {
      try { bDir = await booksRoot.getDirectoryHandle(safeBook, { create: true }); } catch (_) { bDir = null; }
    }
    const memMap = new Map();
    // Serialize OPFS writes (1 open handle at a time -> 100% safe on iOS WebKit & Chromium handle limits!)
    let opfsChain = Promise.resolve();
    const uz = new window.fflate.Unzip();
    uz.register(window.fflate.UnzipPassThrough);
    if (window.fflate.UnzipInflate) uz.register(window.fflate.UnzipInflate);

    uz.onfile = (file) => {
      const entryName = file.name;
      if (!entryName || entryName.endsWith("/")) return;
      const flatName = entryName.replace(/\//g, "__");
      const parts = [];
      file.ondata = (err, chunk, final) => {
        if (err) { parts.length = 0; return; }
        if (chunk && chunk.byteLength) {
          const copy = new Uint8Array(chunk.byteLength);
          copy.set(chunk);
          parts.push(copy);
        }
        if (final) {
          const blob = new Blob(parts, { type: "application/json" });
          parts.length = 0;
          if (bDir) {
            opfsChain = opfsChain.then(async () => {
              const fh = await bDir.getFileHandle(flatName, { create: true });
              const w = await fh.createWritable();
              await w.write(blob);
              await w.close();
            });
          } else {
            memMap.set(entryName, blob);
          }
        }
      };
      file.start();
    };

    if (source instanceof Response && source.body && typeof source.body.getReader === "function") {
      const reader = source.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) { uz.push(new Uint8Array(0), true); break; }
        if (value && value.byteLength) uz.push(value, false);
      }
    } else {
      const buf = source instanceof Blob ? await source.arrayBuffer() : source;
      const u8 = new Uint8Array(buf);
      const CHUNK = 512 * 1024;
      for (let off = 0; off < u8.byteLength; off += CHUNK) {
        const end = Math.min(u8.byteLength, off + CHUNK);
        uz.push(u8.subarray(off, end), end >= u8.byteLength);
      }
    }
    await opfsChain;
    if (bDir) {
      try {
        const mh = await bDir.getFileHandle("_v43_meta.json", { create: true });
        const mw = await mh.createWritable();
        await mw.write(JSON.stringify({ pack_sha256: String(expectedSha256 || ""), updated_at: new Date().toISOString() }));
        await mw.close();
      } catch (_) {}
    } else {
      memBooks.set(safeBook, { sha256: String(expectedSha256 || ""), files: memMap });
    }
    const toc = await loadAkiBookToc(bookId, expectedSha256);
    const totalChapters = (toc && (toc.total_chapters || (Array.isArray(toc.chapters) ? toc.chapters.length : 0))) || 0;
    return { toc, totalChapters };
  }

  async function loadAkiBookToc(bookId, expectedSha256) {
    const safeBook = sanitizeKey("book_" + bookId);
    const booksRoot = await getOpfsBooksRoot();
    if (booksRoot) {
      try {
        const bDir = await booksRoot.getDirectoryHandle(safeBook, { create: false });
        if (expectedSha256) {
          let cachedSha = "";
          try { cachedSha = JSON.parse(await (await (await bDir.getFileHandle("_v43_meta.json")).getFile()).text()).pack_sha256 || ""; } catch (_) {}
          if (cachedSha !== String(expectedSha256)) return null;
        }
        const f = await (await bDir.getFileHandle("toc.json", { create: false })).getFile();
        const toc = nfcDeep(JSON.parse(await f.text()));
        if (toc && Array.isArray(toc.chapters)) {
          toc.chapters = toc.chapters.map((c) => ({
            chapter_number: Number(c.chapter_number || c.n || 0),
            title: c.title || c.t || "",
            vol: c.vol || c.v || ""
          }));
        }
        return toc;
      } catch (_) {}
    }
    const mb = memBooks.get(safeBook);
    if (mb && (!expectedSha256 || mb.sha256 === String(expectedSha256)) && mb.files.has("toc.json")) {
      const toc = nfcDeep(JSON.parse(await mb.files.get("toc.json").text()));
      if (toc && Array.isArray(toc.chapters)) {
        toc.chapters = toc.chapters.map((c) => ({
          chapter_number: Number(c.chapter_number || c.n || 0),
          title: c.title || c.t || "",
          vol: c.vol || c.v || ""
        }));
      }
      return toc;
    }
    return null;
  }

  const volCache = new Map();
  async function loadAkiBookChapter(bookId, chNum, volFile) {
    const safeBook = sanitizeKey("book_" + bookId);
    let vf = volFile || "";
    if (!vf) {
      const toc = await loadAkiBookToc(bookId, "");
      if (toc && Array.isArray(toc.chapters)) {
        const hit = toc.chapters.find((c) => Number(c.chapter_number) === Number(chNum));
        if (hit && hit.vol) vf = hit.vol;
      }
    }
    if (!vf) {
      const volIdx = Math.max(1, Math.floor((Number(chNum) - 1) / 100) + 1);
      vf = `vol_${String(volIdx).padStart(2, "0")}.json`;
    }
    const cacheId = `${safeBook}::${vf}`;
    let volObj = volCache.get(cacheId);
    if (!volObj) {
      const booksRoot = await getOpfsBooksRoot();
      if (booksRoot) {
        try {
          const bDir = await booksRoot.getDirectoryHandle(safeBook, { create: false });
          const f = await (await bDir.getFileHandle(vf.replace(/\//g, "__"), { create: false })).getFile();
          volObj = nfcDeep(JSON.parse(await f.text()));
        } catch (_) {}
      }
      if (!volObj) {
        const mb = memBooks.get(safeBook);
        if (mb && mb.files.has(vf)) {
          volObj = nfcDeep(JSON.parse(await mb.files.get(vf).text()));
        }
      }
      if (volObj) {
        if (volCache.size >= 4) volCache.delete(volCache.keys().next().value);
        volCache.set(cacheId, volObj);
      }
    }
    if (!volObj) return null;
    const item = volObj[String(chNum)];
    if (!item) return null;
    const t = item.t || item.title || `Chương ${chNum}`;
    return {
      book_id: bookId,
      chapter_number: Number(item.n || chNum),
      title: t,
      chapter_title: t,
      paragraphs: Array.isArray(item.p) ? item.p : (Array.isArray(item.paragraphs) ? item.paragraphs : [])
    };
  }

  window.AkiZipReader = {
    engine: "fflate@0.8.4+OPFS+V54-LRU",
    parseZipStored,
    unpackAkiChap,
    unpackAkiChapStream,
    openFromOpfs,
    listOpfsChapters,
    deleteOpfsChapter,
    touchOpfsLru,
    setOpfsPinned,
    isOpfsPinned,
    getOpfsBudgetMb,
    setOpfsBudgetMb,
    enforceOpfsLruBudget,
    unpackAkiBookStream,
    loadAkiBookToc,
    loadAkiBookChapter,
    sanitizeKey
  };
})();
