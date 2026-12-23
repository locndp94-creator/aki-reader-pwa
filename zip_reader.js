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

  async function openFromOpfs(cacheKey) {
    const opfsRoot = await getOpfsChaptersRoot();
    if (!opfsRoot) return null;
    const safeKey = sanitizeKey(cacheKey);
    try {
      const chDir = await opfsRoot.getDirectoryHandle(safeKey, { create: false });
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

  async function unpackAkiChapStream(source, cacheKey) {
    // 1. Fast-path: already extracted to OPFS disk? Zero RAM, zero unzip!
    if (cacheKey) {
      const existing = await openFromOpfs(cacheKey);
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
      const opened = await openFromOpfs(cacheKey);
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

  window.AkiZipReader = {
    engine: "fflate@0.8.4+OPFS",
    parseZipStored,
    unpackAkiChap,
    unpackAkiChapStream,
    openFromOpfs,
    listOpfsChapters,
    deleteOpfsChapter,
    sanitizeKey
  };
})();
