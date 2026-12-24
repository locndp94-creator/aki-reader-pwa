/* AKI Reader V40.0 FINAL FREEZE — Streaming fflate (MIT v0.8.4) + OPFS Low-RAM `.akichap` Unpacker
 * - Streams .akichap in 512 KiB chunks through window.fflate.Unzip (supports both ZIP_STORED & ZIP_DEFLATED)
 * - Writes each extracted entry directly to OPFS (navigator.storage.getDirectory()) to avoid pinning ~25 MB in iPhone/Tablet JS Heap
 * - Falls back cleanly to per-entry Blob if OPFS is restricted (private browsing)
 */
(function () {
  "use strict";

  const decoder = new TextDecoder("utf-8");
  const OPFS_ROOT_FOLDER = "aki_v40_opfs_chapters";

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
        for await (const [, fh] of handle.entries()) {
          if (fh.kind === "file") {
            const f = await fh.getFile();
            bytes += f.size;
            files++;
          }
        }
        list.push({ key: name, bytes, files });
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

  async function unpackAkiChapStream(source, cacheKey, packSha256) {
    // 1. Fast-path: already extracted to OPFS disk with matching SHA-256?
    if (cacheKey) {
      const existing = await openFromOpfs(cacheKey, packSha256);
      if (existing) return existing;
    }

    if (!window.fflate || typeof window.fflate.Unzip !== "function") {
      throw new Error("fflate library not loaded");
    }

    const opfsRoot = cacheKey ? await getOpfsChaptersRoot() : null;
    let chDir = null;
    if (opfsRoot) {
      try {
        chDir = await opfsRoot.getDirectoryHandle(sanitizeKey(cacheKey), { create: true });
      } catch (_) {
        chDir = null;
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
    const writePromises = [];
    const uz = new window.fflate.Unzip();
    uz.register(window.fflate.UnzipPassThrough);
    if (window.fflate.UnzipInflate) uz.register(window.fflate.UnzipInflate);

    uz.onfile = (file) => {
      const entryName = file.name;
      if (!entryName || entryName.endsWith("/")) return;
      const flatName = entryName.replace(/\//g, "__");
      if (bDir) {
        let done;
        writePromises.push(new Promise((r) => { done = r; }));
        let wRef = null;
        let q = bDir.getFileHandle(flatName, { create: true }).then((h) => h.createWritable()).then((w) => { wRef = w; }).catch(() => { wRef = null; });
        file.ondata = (err, chunk, final) => {
          if (err) { q = q.then(() => wRef && wRef.close().catch(() => {})).finally(done); return; }
          if (chunk && chunk.byteLength) {
            const copy = new Uint8Array(chunk.byteLength);
            copy.set(chunk);
            q = q.then(() => wRef && wRef.write(copy));
          }
          if (final) q = q.then(() => wRef && wRef.close()).catch(() => {}).finally(done);
        };
        file.start();
      } else {
        const parts = [];
        file.ondata = (err, chunk, final) => {
          if (err) return;
          if (chunk && chunk.byteLength) { const c = new Uint8Array(chunk.byteLength); c.set(chunk); parts.push(c); }
          if (final) { memMap.set(entryName, new Blob(parts, { type: "application/json" })); parts.length = 0; }
        };
        file.start();
      }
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
    await Promise.all(writePromises);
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
    engine: "fflate@0.8.4+OPFS+V43",
    parseZipStored,
    unpackAkiChap,
    unpackAkiChapStream,
    openFromOpfs,
    listOpfsChapters,
    deleteOpfsChapter,
    unpackAkiBookStream,
    loadAkiBookToc,
    loadAkiBookChapter,
    sanitizeKey
  };
})();
