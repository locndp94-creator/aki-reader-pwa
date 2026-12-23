/* Zero-Dependency Browser ZIP_STORED Reader for AKI `.akichap` Archives */
(function () {
  "use strict";

  const decoder = new TextDecoder("utf-8");

  function parseZipStored(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    const len = bytes.length;
    if (len < 22) throw new Error("Invalid .akichap archive (too small)");

    // Locate End of Central Directory (0x06054b50)
    let eocdOffset = -1;
    const minSearch = Math.max(0, len - 65557);
    for (let i = len - 22; i >= minSearch; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) throw new Error("Invalid .akichap archive (missing EOCD)");

    const cdCount = view.getUint16(eocdOffset + 10, true);
    let cdOffset = view.getUint32(eocdOffset + 16, true);
    const entries = new Map();

    for (let idx = 0; idx < cdCount; idx++) {
      if (view.getUint32(cdOffset, true) !== 0x02014b50) {
        throw new Error("Corrupt central directory entry");
      }
      const method = view.getUint16(cdOffset + 10, true);
      const compSize = view.getUint32(cdOffset + 20, true);
      const nameLen = view.getUint16(cdOffset + 28, true);
      const extraLen = view.getUint16(cdOffset + 30, true);
      const commentLen = view.getUint16(cdOffset + 32, true);
      const localHeaderOffset = view.getUint32(cdOffset + 42, true);

      const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
      cdOffset += 46 + nameLen + extraLen + commentLen;

      if (method !== 0) {
        throw new Error(`Unsupported compression method ${method} for ${name}; expected ZIP_STORED (0)`);
      }
      if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
        throw new Error(`Invalid local header for ${name}`);
      }
      const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      entries.set(name, bytes.subarray(dataStart, dataStart + compSize));
    }

    return entries;
  }

  async function unpackAkiChap(arrayBuffer) {
    const entries = parseZipStored(arrayBuffer);
    const metaBytes = entries.get("chapter.json");
    if (!metaBytes) throw new Error(".akichap missing chapter.json");
    const chapter = JSON.parse(decoder.decode(metaBytes));

    let audioBlobUrl = "";
    const audioBytes = entries.get(chapter.audio_file || "audio.m4a");
    if (audioBytes && audioBytes.length > 0) {
      const audioBlob = new Blob([audioBytes], { type: "audio/mp4" });
      audioBlobUrl = URL.createObjectURL(audioBlob);
    }

    const panelUrls = {};
    for (const [name, data] of entries.entries()) {
      if (name.startsWith("panels/")) {
        const mime = name.toLowerCase().endsWith(".png") ? "image/png" : "image/webp";
        panelUrls[name] = URL.createObjectURL(new Blob([data], { type: mime }));
      }
    }

    const panels = (chapter.panels || []).map((p) => ({
      ...p,
      image_url: panelUrls[p.file] || ""
    }));

    return {
      chapter,
      audioBlobUrl,
      panels,
      revokeAll() {
        if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl);
        Object.values(panelUrls).forEach((u) => URL.revokeObjectURL(u));
      }
    };
  }

  window.AkiZipReader = { parseZipStored, unpackAkiChap };
})();
