/* AKI Reader V54.0A — Shared Zero-CLS 3-Line Rolling Cinema Subtitle Engine (PC <-> Cloud PWA)
 * Pure JS, zero external dependencies, strict CSP ('self').
 * Splits long sentences (p50=27, p90=51, max=69 words) into 16-22 word sliding chunks using
 * word_timings[] (with proportional fallback) so the 3-line Cinema dock maintains CLS = 0.000
 * and >= 44px tap targets on Prev/Next across iPhone 390x844, Vivo Pad 3 Pro, and Desktop.
 */
(function (global) {
  "use strict";

  const PUNCT_END_RE = /[,;:—–…\.!?。！？、»”"]+$/;

  function nfc(s) {
    return typeof s === "string" ? s.normalize("NFC") : String(s || "");
  }

  function tokenizeWords(text) {
    return nfc(text).trim().split(/\s+/).filter(Boolean);
  }

  /**
   * Build virtual 16-22 word subtitle chunks from line_timings + word_timings.
   */
  function buildChunks(lineTimings, wordTimings, opts) {
    const lines = Array.isArray(lineTimings) ? lineTimings : [];
    const words = Array.isArray(wordTimings) ? wordTimings : [];
    const targetWords = Math.max(12, Math.min(24, Number((opts && opts.targetWords) || 18)));
    const maxWords = Math.max(targetWords + 2, Math.min(26, Number((opts && opts.maxWords) || 22)));

    // Index word_timings by line_index if available
    const wordsByLine = new Map();
    for (let wi = 0; wi < words.length; wi++) {
      const w = words[wi];
      const li = Number(w.line_index != null ? w.line_index : -1);
      if (li >= 0) {
        if (!wordsByLine.has(li)) wordsByLine.set(li, []);
        wordsByLine.get(li).push({
          word: nfc(w.word || ""),
          start_sec: Number(w.start_sec || 0),
          end_sec: Number(w.end_sec || w.start_sec || 0),
          wi: wi,
        });
      }
    }

    const chunks = [];
    for (let li = 0; li < lines.length; li++) {
      const lt = lines[li];
      const text = nfc(lt.text || "").trim();
      if (!text) continue;
      const lineStart = Number(lt.start_sec != null ? lt.start_sec : (Number(lt.start_ms || 0) / 1000));
      const lineEnd = Number(lt.end_sec != null ? lt.end_sec : (Number(lt.end_ms || 0) / 1000)) || (lineStart + 2.0);
      const speaker = nfc(lt.speaker || "");
      const voiceName = nfc(lt.voice_name || (speaker ? "VieNeu" : "Piper Ngọc Ngạn"));

      let lw = wordsByLine.get(li);
      if (!lw || !lw.length) {
        const toks = tokenizeWords(text);
        const span = Math.max(0.25, lineEnd - lineStart);
        lw = toks.map((tok, idx) => ({
          word: tok,
          start_sec: lineStart + (span * idx) / Math.max(1, toks.length),
          end_sec: lineStart + (span * (idx + 1)) / Math.max(1, toks.length),
          wi: -1,
        }));
      }

      if (lw.length <= maxWords) {
        chunks.push({
          chunk_idx: chunks.length,
          line_index: li,
          start_sec: Number(lw[0].start_sec || lineStart),
          end_sec: Number(lw[lw.length - 1].end_sec || lineEnd),
          line_end_sec: lineEnd,
          speaker: speaker,
          voice_name: voiceName,
          text: lw.map((x) => x.word).join(" "),
          words: lw,
        });
        continue;
      }

      // Slice long sentence into natural 16-22 word chunks preferring punctuation boundaries
      let pos = 0;
      while (pos < lw.length) {
        const rem = lw.length - pos;
        if (rem <= maxWords) {
          const sl = lw.slice(pos);
          chunks.push({
            chunk_idx: chunks.length,
            line_index: li,
            start_sec: Number(sl[0].start_sec || lineStart),
            end_sec: Number(sl[sl.length - 1].end_sec || lineEnd),
            line_end_sec: lineEnd,
            speaker: speaker,
            voice_name: voiceName,
            text: sl.map((x) => x.word).join(" "),
            words: sl,
          });
          break;
        }
        // Avoid leaving a tiny 1-4 word orphan tail
        let splitLen = targetWords;
        const minLen = Math.max(10, targetWords - 5);
        const hiLen = Math.min(maxWords, rem - 5 >= minLen ? maxWords : Math.ceil(rem / 2));
        let bestBreak = -1;
        for (let k = hiLen; k >= minLen; k--) {
          if (PUNCT_END_RE.test(lw[pos + k - 1].word)) {
            bestBreak = k;
            break;
          }
        }
        splitLen = bestBreak > 0 ? bestBreak : Math.min(hiLen, targetWords);
        if (splitLen < 6) splitLen = Math.min(maxWords, rem);
        const sl = lw.slice(pos, pos + splitLen);
        chunks.push({
          chunk_idx: chunks.length,
          line_index: li,
          start_sec: Number(sl[0].start_sec || lineStart),
          end_sec: Number(sl[sl.length - 1].end_sec || lineEnd),
          line_end_sec: lineEnd,
          speaker: speaker,
          voice_name: voiceName,
          text: sl.map((x) => x.word).join(" "),
          words: sl,
        });
        pos += splitLen;
      }
    }
    return chunks;
  }

  function findActiveChunkIndex(chunks, curSec) {
    if (!chunks || !chunks.length) return -1;
    const t = Number(curSec || 0);
    // Binary search for last chunk with start_sec <= t + 0.05
    let lo = 0, hi = chunks.length - 1, ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (Number(chunks[mid].start_sec || 0) <= t + 0.05) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  function getActiveLineEndSec(lineTimings, curSec) {
    const lines = Array.isArray(lineTimings) ? lineTimings : [];
    if (!lines.length) return Number(curSec || 0) + 1.0;
    const t = Number(curSec || 0);
    for (let i = 0; i < lines.length; i++) {
      const st = Number(lines[i].start_sec != null ? lines[i].start_sec : (Number(lines[i].start_ms || 0) / 1000));
      const en = Number(lines[i].end_sec != null ? lines[i].end_sec : (Number(lines[i].end_ms || 0) / 1000)) || (st + 2.0);
      if (t >= st - 0.05 && t <= en + 0.15) return en;
    }
    for (let i = 0; i < lines.length; i++) {
      const en = Number(lines[i].end_sec != null ? lines[i].end_sec : (Number(lines[i].end_ms || 0) / 1000));
      if (en > t) return en;
    }
    return t + 0.5;
  }

  function renderActiveChunkWords(curEl, chunk, curSec) {
    if (!curEl) return;
    if (!chunk) {
      curEl.textContent = "Mở một chương để thưởng thức Cinema đồng bộ 3 dòng.";
      curEl.dataset.chunkIdx = "-1";
      return;
    }
    const needRebuild = curEl.dataset.chunkIdx !== String(chunk.chunk_idx);
    if (needRebuild) {
      curEl.dataset.chunkIdx = String(chunk.chunk_idx);
      curEl.innerHTML = "";
      const frag = document.createDocumentFragment();
      (chunk.words || []).forEach((w, idx) => {
        const sp = document.createElement("span");
        sp.className = "v54-kw";
        sp.dataset.wstart = String(w.start_sec);
        sp.dataset.wend = String(w.end_sec);
        sp.dataset.localIdx = String(idx);
        sp.textContent = w.word + " ";
        frag.appendChild(sp);
      });
      if (!frag.childNodes.length) {
        curEl.textContent = chunk.text;
      } else {
        curEl.appendChild(frag);
      }
    }
    updateWordHighlight(curEl, curSec);
  }

  function updateWordHighlight(curEl, curSec) {
    if (!curEl) return;
    const t = Number(curSec || 0);
    const spans = curEl.querySelectorAll(".v54-kw");
    if (!spans.length) return;
    let activeLocal = -1;
    for (let i = 0; i < spans.length; i++) {
      const st = Number(spans[i].dataset.wstart || 0);
      const en = Number(spans[i].dataset.wend || st);
      if (t >= st && t <= en + 0.12) {
        activeLocal = i;
        break;
      }
      if (t >= st) activeLocal = i;
    }
    for (let i = 0; i < spans.length; i++) {
      const sp = spans[i];
      const isNow = i === activeLocal;
      const isSpoken = activeLocal >= 0 && i < activeLocal;
      sp.classList.toggle("is-now", isNow);
      sp.classList.toggle("is-spoken", isSpoken);
    }
  }

  /**
   * Render Prev / Cur / Next into fixed-height 0-CLS slots.
   */
  function renderThreeLine(chunks, activeIdx, curSec, els) {
    if (!els) return;
    const prevChunk = activeIdx > 0 ? chunks[activeIdx - 1] : null;
    const curChunk = activeIdx >= 0 && activeIdx < chunks.length ? chunks[activeIdx] : null;
    const nextChunk = activeIdx >= 0 && activeIdx + 1 < chunks.length ? chunks[activeIdx + 1] : null;

    if (els.prev) {
      els.prev.textContent = prevChunk ? prevChunk.text : "—";
      els.prev.dataset.seekSec = prevChunk ? String(prevChunk.start_sec) : "";
      els.prev.disabled = !prevChunk;
      els.prev.classList.toggle("is-empty", !prevChunk);
    }
    if (els.cur) {
      renderActiveChunkWords(els.cur, curChunk, curSec);
    }
    if (els.next) {
      els.next.textContent = nextChunk ? nextChunk.text : "—";
      els.next.dataset.seekSec = nextChunk ? String(nextChunk.start_sec) : "";
      els.next.disabled = !nextChunk;
      els.next.classList.toggle("is-empty", !nextChunk);
    }
    if (els.speaker && curChunk) {
      els.speaker.textContent = curChunk.speaker
        ? `🎭 ${curChunk.speaker} (${curChunk.voice_name})`
        : `🎙 Người dẫn chuyện · ${curChunk.voice_name}`;
    }
    if (els.legacyText && curChunk) {
      els.legacyText.textContent = curChunk.text;
    }
  }

  global.AkiV54Sub3 = {
    buildChunks: buildChunks,
    findActiveChunkIndex: findActiveChunkIndex,
    getActiveLineEndSec: getActiveLineEndSec,
    renderThreeLine: renderThreeLine,
    updateWordHighlight: updateWordHighlight,
  };
})(window);
