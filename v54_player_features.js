/* AKI Reader V54.5 — Display Controls, Zero-CLS 3-Line Cinema, Audio-Only, Low-Memory ZIP_STORED Blob.slice Pocket Session (6-ch ~100m) & Wall-Clock Sleep Countdown Timer
 * Strictly CSP 'self', zero CDN, zero 60m inactivity hack, zero audio.volume fade-out on iOS, zero full-file fflate.unzipSync RAM duplication for ZIP_STORED .akisession.
 */
(function (global) {
  "use strict";

  const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || "") ||
    (navigator.platform === "MacIntel" && Number(navigator.maxTouchPoints || 0) > 1);

  function fmtMMSS(sec) {
    const s = Math.max(0, Math.floor(Number(sec || 0)));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function detectViewportTier() {
    const w = window.innerWidth || 0;
    const h = window.innerHeight || 0;
    const dpr = Number(window.devicePixelRatio || 1).toFixed(2);
    const isPortrait = h >= w;
    let tier = "Desktop/Tablet-Landscape (2-col)";
    if (w <= 600) tier = "Phone <=600px (1-col)";
    else if (w <= 920 && isPortrait) tier = "Tablet-Portrait 601-920px (1-col)";
    return { w, h, dpr, ori: isPortrait ? "portrait" : "landscape", tier };
  }

  /**
   * V54.5 Track B.4 — Low-Memory ZIP_STORED Reader for `.akisession` (6 chapters ≈ 90 MB):
   * 1. Reads ONLY the tail <= 65 KB of Blob/File to locate EOCD (0x06054b50) & Central Directory (0x02014b50).
   * 2. Reads ONLY the exact 30-byte Local File Header (0x04034b50) at `localHeaderOffset` to compute
   *    `dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen` (handles LFH extraLen != CD extraLen!).
   * 3. Verifies ZIP_STORED (`method === 0`), size bounds, and MP4 `ftyp` header magic on `session_audio.m4a`,
   *    returning a sliced Blob (`packBlob.slice(dataStart, dataStart + size, "audio/mp4")`) to avoid
   *    allocating a duplicate 90 MB Uint8Array via `fflate.unzipSync`!
   */
  async function parseStoredZipFromBlob(packBlob) {
    const total = packBlob.size;
    if (total < 22) throw new Error("Tệp .akisession quá nhỏ hoặc bị cắt cụt.");
    const tailSize = Math.min(total, 65557);
    const tailOffset = total - tailSize;
    const tailBuf = await packBlob.slice(tailOffset, total).arrayBuffer();
    const tv = new DataView(tailBuf);

    // Search backwards for End of Central Directory signature 0x06054b50
    let eocdPos = -1;
    for (let i = tailSize - 22; i >= 0; i--) {
      if (tv.getUint32(i, true) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos < 0) throw new Error("Không tìm thấy EOCD trong tệp .akisession.");

    const cdEntries = tv.getUint16(eocdPos + 10, true);
    const cdSize = tv.getUint32(eocdPos + 12, true);
    const cdOffset = tv.getUint32(eocdPos + 16, true);
    if (cdOffset + cdSize > total) throw new Error("Central Directory vượt quá kích thước .akisession.");

    const cdBuf = await packBlob.slice(cdOffset, cdOffset + cdSize).arrayBuffer();
    const cdv = new DataView(cdBuf);
    const dec = new TextDecoder("utf-8");
    const entries = {};
    let pos = 0;

    for (let n = 0; n < cdEntries && pos + 46 <= cdSize; n++) {
      if (cdv.getUint32(pos, true) !== 0x02014b50) break;
      const method = cdv.getUint16(pos + 10, true);
      const crc32 = cdv.getUint32(pos + 16, true);
      const compSize = cdv.getUint32(pos + 20, true);
      const uncompSize = cdv.getUint32(pos + 24, true);
      const nameLen = cdv.getUint16(pos + 28, true);
      const extraLen = cdv.getUint16(pos + 30, true);
      const commentLen = cdv.getUint16(pos + 32, true);
      const localOffset = cdv.getUint32(pos + 42, true);
      const name = dec.decode(new Uint8Array(cdBuf, pos + 46, nameLen));

      // Read exact 30-byte Local File Header to compute true dataStart!
      const lfhBuf = await packBlob.slice(localOffset, localOffset + 30).arrayBuffer();
      const lfhv = new DataView(lfhBuf);
      if (lfhv.getUint32(0, true) !== 0x04034b50) {
        throw new Error(`Local File Header không hợp lệ cho ${name}`);
      }
      const lfhNameLen = lfhv.getUint16(26, true);
      const lfhExtraLen = lfhv.getUint16(28, true);
      const dataStart = localOffset + 30 + lfhNameLen + lfhExtraLen;
      if (dataStart + compSize > total) {
        throw new Error(`Dữ liệu ${name} bị cắt cụt trong .akisession.`);
      }
      entries[name] = { name, method, crc32, compSize, uncompSize, localOffset, dataStart };
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  const AkiV54Player = {
    artCoverMode: false,
    ambientBlurOn: false,
    audioOnlyMode: false,
    _sub3Chunks: [],
    _lastSub3ChunkIdx: -1,
    // V54.5 Wall-Clock Sleep Countdown Timer (replaces 60m inactivity auto-off!)
    _sleepMode: "off",            // "off" | "mins" | "chapter"
    _sleepDeadlineMs: 0,          // epoch ms when timer expires (wall-clock)
    _sleepFgTimer: null,          // foreground fallback timeout
    _pendingSentenceStopEndSec: null,
    _sleepTargetChapterNum: 0,    // locked chapter for "Hết chương" mode inside 6-ch .akisession
    _wakeLockSentinel: null,
    _activePocketSession: null,
    _pocketAudioBlobUrl: "",
    _pocketLastReportedChapter: -1,
    _inited: false,

    init() {
      if (this._inited) return;
      this._inited = true;

      this.artCoverMode = localStorage.getItem("aki_v54_art_cover") === "1";
      this.ambientBlurOn = localStorage.getItem("aki_v54_ambient_blur") === "1";
      this.audioOnlyMode = localStorage.getItem("aki_v54_audio_only") === "1";

      this.bindDisplayToggles();
      this.bindViewportTelemetry();
      this.bindCinemaSub3Clicks();
      this.bindAudioOnlyAndSleepTimer();
      this.bindPocketSessionButton();

      this.applyDisplayClasses();
      this.applyAudioOnlyUI();
      this.updateSleepCountdownUI();
    },

    getApp() {
      return global.AkiPWA || global.AkiCloudPWA || null;
    },

    bindDisplayToggles() {
      const btnFit = document.getElementById("btn-pwa-art-fit");
      const btnBlur = document.getElementById("btn-pwa-art-blur");
      btnFit?.addEventListener("click", () => {
        this.artCoverMode = !this.artCoverMode;
        localStorage.setItem("aki_v54_art_cover", this.artCoverMode ? "1" : "0");
        this.applyDisplayClasses();
        this.getApp()?.toast?.(this.artCoverMode ? "🖼 Tràn khung (Cover)" : "⛶ Khít tranh (100% không cắt)");
      });
      btnBlur?.addEventListener("click", () => {
        this.ambientBlurOn = !this.ambientBlurOn;
        localStorage.setItem("aki_v54_ambient_blur", this.ambientBlurOn ? "1" : "0");
        this.applyDisplayClasses();
        this.syncBlurBgFromListenImg();
        this.getApp()?.toast?.(this.ambientBlurOn ? "✨ Đã bật viền mờ Ambient Blur" : "⬛ Nền tối chuẩn #080c14 (tiết kiệm RAM)");
      });
    },

    applyDisplayClasses() {
      const wrap = document.getElementById("pwa-listen-art-wrap");
      const btnFit = document.getElementById("btn-pwa-art-fit");
      const btnBlur = document.getElementById("btn-pwa-art-blur");
      if (wrap) {
        wrap.classList.toggle("is-cover", this.artCoverMode);
        wrap.classList.toggle("has-ambient-blur", this.ambientBlurOn);
      }
      if (btnFit) {
        btnFit.classList.toggle("is-active", !this.artCoverMode);
        btnFit.textContent = this.artCoverMode ? "⛶ Tràn" : "⛶ Khít";
      }
      if (btnBlur) btnBlur.classList.toggle("is-active", this.ambientBlurOn);
    },

    syncBlurBgFromListenImg(srcOverride) {
      const img = document.getElementById("pwa-listen-img");
      const blur = document.getElementById("pwa-listen-art-blur");
      if (!blur) return;
      const src = srcOverride || (img && img.src) || "";
      if (this.ambientBlurOn && !this.audioOnlyMode && src) {
        if (blur.src !== src) blur.src = src;
      } else {
        blur.removeAttribute("src");
      }
    },

    bindViewportTelemetry() {
      const update = () => {
        const el = document.getElementById("pwa-viewport-telemetry");
        if (!el) return;
        const v = detectViewportTier();
        el.textContent = `📐 Viewport: ${v.w}×${v.h} @ ${v.dpr}x (${v.ori}) · ${v.tier}`;
      };
      update();
      window.addEventListener("resize", update, { passive: true });
      window.addEventListener("orientationchange", () => window.setTimeout(update, 150), { passive: true });
    },

    // === Zero-CLS 3-Line Cinema Subtitle ===
    bindCinemaSub3Clicks() {
      const prevBtn = document.getElementById("pwa-cinema-line-prev");
      const nextBtn = document.getElementById("pwa-cinema-line-next");
      const seekFromBtn = (btn) => {
        if (!btn || btn.disabled) return;
        const sec = Number(btn.dataset.seekSec);
        if (!Number.isFinite(sec) || sec < 0) return;
        const audio = document.getElementById("pwa-audio");
        if (audio && audio.src) {
          audio.currentTime = sec;
          this.updateCinemaThreeLine(sec, true);
          audio.play().catch(() => {});
        }
      };
      prevBtn?.addEventListener("click", () => seekFromBtn(prevBtn));
      nextBtn?.addEventListener("click", () => seekFromBtn(nextBtn));
    },

    onChapterLoaded(ch) {
      this._pendingSentenceStopEndSec = null;
      this._lastSub3ChunkIdx = -1;
      if (this._sleepMode === "chapter" && ch && ch.chapter_number) {
        this._sleepTargetChapterNum = Number(ch.chapter_number);
      }
      const timings = (ch && ch.line_timings) || [];
      const wTimings = (ch && ch.word_timings) || [];
      if (global.AkiV54Sub3) {
        this._sub3Chunks = global.AkiV54Sub3.buildChunks(timings, wTimings, { targetWords: 18, maxWords: 22 });
      } else {
        this._sub3Chunks = [];
      }
      this.updateCinemaThreeLine(0, true);
      this.syncBlurBgFromListenImg();
    },

    getCinemaEls() {
      return {
        prev: document.getElementById("pwa-cinema-line-prev"),
        cur: document.getElementById("pwa-cinema-line-cur"),
        next: document.getElementById("pwa-cinema-line-next"),
        speaker: document.getElementById("pwa-cinema-speaker"),
        legacyText: document.getElementById("pwa-cinema-text"),
      };
    },

    updateCinemaThreeLine(curSec, force) {
      if (!global.AkiV54Sub3 || !this._sub3Chunks.length) return;
      const idx = global.AkiV54Sub3.findActiveChunkIndex(this._sub3Chunks, curSec);
      const els = this.getCinemaEls();
      if (force || idx !== this._lastSub3ChunkIdx) {
        this._lastSub3ChunkIdx = idx;
        global.AkiV54Sub3.renderThreeLine(this._sub3Chunks, idx, curSec, els);
      } else {
        global.AkiV54Sub3.updateWordHighlight(els.cur, curSec);
      }
    },

    async releaseWakeLock() {
      try {
        if (this._wakeLockSentinel) {
          await this._wakeLockSentinel.release();
          this._wakeLockSentinel = null;
        }
      } catch (_) {}
    },

    // === Audio-Only Mode (Pure <audio>, kills WebGL / rAF / image decode cleanly!) ===
    setAudioOnlyMode(on) {
      const next = Boolean(on);
      this.audioOnlyMode = next;
      localStorage.setItem("aki_v54_audio_only", next ? "1" : "0");
      const app = this.getApp();
      if (app) {
        app.audioOnlyMode = next;
        if (next) {
          try { app._depthRenderer?.stop?.(); } catch (_) {}
          try { app.stopPwaWordLoop?.(); } catch (_) {}
          const eqSel = document.getElementById("pwa-eq");
          const ambSel = document.getElementById("pwa-ambient");
          if (eqSel && eqSel.value !== "standard") { eqSel.value = "standard"; eqSel.dispatchEvent(new Event("change")); }
          if (ambSel && ambSel.value !== "off") { ambSel.value = "off"; ambSel.dispatchEvent(new Event("change")); }
          this.releaseWakeLock();
        } else {
          const audio = document.getElementById("pwa-audio");
          if (audio) {
            app.syncListenPanel?.(Number(audio.currentTime || 0), Number(audio.duration || 0), true);
            if (!audio.paused) app.startPwaWordLoop?.(audio);
          }
        }
      }
      this.applyAudioOnlyUI();
      this.syncBlurBgFromListenImg();
      app?.toast?.(next
        ? "🎧 Đã bật Chỉ phát âm thanh (tắt ảnh & WebGL, dùng <audio> thuần để khóa màn hình bền bỉ hơn)."
        : "🖼 Đã bật lại hiển thị tranh & hiệu ứng.");
    },

    applyAudioOnlyUI() {
      const on = this.audioOnlyMode;
      const app = this.getApp();
      if (app) app.audioOnlyMode = on;

      const listenArt = document.getElementById("pwa-listen-art-wrap");
      const listenAo = document.getElementById("pwa-listen-audio-only-card");
      const cinFrame = document.getElementById("pwa-cinema-frame");
      const cinAo = document.getElementById("pwa-cinema-audio-only-card");
      const btnListenAo = document.getElementById("btn-pwa-audio-only");
      const btnCinAo = document.getElementById("btn-pwa-cinema-audio-only");
      const cinImg = document.getElementById("pwa-cinema-img");

      if (listenArt) listenArt.hidden = on;
      if (listenAo) listenAo.hidden = !on;
      if (cinFrame) cinFrame.hidden = on;
      if (cinAo) cinAo.hidden = !on;
      if (btnListenAo) btnListenAo.classList.toggle("is-active", on);
      if (btnCinAo) btnCinAo.classList.toggle("is-active", on);
      if (cinImg && on) cinImg.classList.remove("v48-kenburns");
    },

    // === V54.5 Track B.5 — Wall-Clock Sleep Countdown Timer (Tắt · 15 · 30 · 45 · 60 · 90 · Hết chương + "+10p" + Mốc Ngủ) ===
    setSleepMode(val) {
      const app = this.getApp();
      const raw = String(val || "0");
      window.clearTimeout(this._sleepFgTimer);
      this._sleepFgTimer = null;
      this._pendingSentenceStopEndSec = null;

      // Keep dropdowns in sync (Listen, Listen Quick Bar & Cinema)
      const sel1 = document.getElementById("pwa-sleep");
      const sel2 = document.getElementById("pwa-cinema-sleep");
      const sel3 = document.getElementById("pwa-listen-sleep-quick");
      if (sel1 && sel1.value !== raw) sel1.value = raw;
      if (sel2 && sel2.value !== raw) sel2.value = raw;
      if (sel3 && sel3.value !== raw) sel3.value = raw;

      if (raw === "0" || raw === "off") {
        this._sleepMode = "off";
        this._sleepDeadlineMs = 0;
        this._sleepTargetChapterNum = 0;
        if (app) app.sleepUntilChapterEnd = false;
        this.updateSleepCountdownUI();
        app?.toast?.("🌙 Đã tắt hẹn giờ ngủ.");
        return;
      }

      // Save Sleep Start Mark so user can return to where they set the timer!
      this.saveSleepMark("timer_start");

      if (raw === "chapter") {
        this._sleepMode = "chapter";
        this._sleepDeadlineMs = 0;
        this._sleepTargetChapterNum = this.getCurrentChapterNumber();
        if (app) app.sleepUntilChapterEnd = !this._activePocketSession;
        this.updateSleepCountdownUI();
        app?.toast?.(`🌙 Đã hẹn dừng êm khi hết Ch.${this._sleepTargetChapterNum || "hiện tại"}!`);
        return;
      }

      const mins = Math.max(1, Number(raw) || 0);
      this._sleepMode = "mins";
      this._sleepDeadlineMs = Date.now() + mins * 60 * 1000;
      if (app) app.sleepUntilChapterEnd = false;
      this._scheduleForegroundCheck();
      this.updateSleepCountdownUI();
      app?.toast?.(`🌙 Đã hẹn giờ tắt sau ${mins} phút (dừng êm cuối câu · wall-clock).`);
    },

    extendSleepTimer(extraMins) {
      const addMs = Math.max(1, Number(extraMins || 10)) * 60 * 1000;
      if (this._sleepMode !== "mins" || !this._sleepDeadlineMs) {
        this._sleepMode = "mins";
        this._sleepDeadlineMs = Date.now() + addMs;
      } else {
        this._sleepDeadlineMs = Math.max(Date.now(), this._sleepDeadlineMs) + addMs;
      }
      this._pendingSentenceStopEndSec = null;
      this._scheduleForegroundCheck();
      this.updateSleepCountdownUI();
      this.getApp()?.toast?.(`🌙 Đã cộng thêm +${extraMins || 10} phút hẹn giờ tắt.`);
    },

    _scheduleForegroundCheck() {
      window.clearTimeout(this._sleepFgTimer);
      if (this._sleepMode !== "mins" || !this._sleepDeadlineMs) return;
      const delay = Math.max(500, this._sleepDeadlineMs - Date.now() + 150);
      this._sleepFgTimer = window.setTimeout(() => {
        const audio = document.getElementById("pwa-audio");
        if (audio) this.checkSleepDeadline(Number(audio.currentTime || 0), "fg_timeout");
      }, Math.min(delay, 2147483000));
    },

    getCurrentChapterNumber() {
      if (this._activePocketSession && this._pocketLastReportedChapter > 0) {
        return this._pocketLastReportedChapter;
      }
      const app = this.getApp();
      return Number(
        (app && app.activeUnpacked && app.activeUnpacked.chapter && app.activeUnpacked.chapter.chapter_number) ||
        (app && app.activeChapterMeta && app.activeChapterMeta.chapter && app.activeChapterMeta.chapter.chapter_number) ||
        (app && app.activeChapterMeta && app.activeChapterMeta.chapter_number) ||
        (app && app.activeReadChapterNum) ||
        0
      );
    },

    saveSleepMark(reason) {
      try {
        const app = this.getApp();
        const audio = document.getElementById("pwa-audio");
        const curSec = Number(audio?.currentTime || 0);
        let chNum = this.getCurrentChapterNumber();
        let localSec = curSec;
        if (this._activePocketSession && Array.isArray(this._activePocketSession.segments)) {
          const seg = this._activePocketSession.segments.find((s) => curSec >= Number(s.start_sec) - 0.1 && curSec < Number(s.end_sec));
          if (seg) {
            chNum = Number(seg.chapter);
            localSec = Math.max(0, curSec - Number(seg.start_sec || 0));
          }
        }
        localStorage.setItem("aki_pwa_sleep_mark", JSON.stringify({
          book_id: app?.getActiveBookId?.() || "",
          chapter: chNum,
          sec: Math.max(0, localSec - 5),
          reason: reason || "sleep",
          saved_at: new Date().toISOString(),
        }));
        const btnSleepMark = document.getElementById("btn-pwa-sleep-mark");
        if (btnSleepMark) btnSleepMark.hidden = false;
      } catch (_) {}
    },

    updateSleepCountdownUI() {
      const aoEl = document.getElementById("pwa-ao-idle-status");
      const cinAoEl = document.getElementById("pwa-cinema-ao-idle");
      const cinPill = document.getElementById("pwa-cinema-idle-pill");
      const listenBadge = document.getElementById("pwa-sleep-countdown-pill");
      const plus10Listen = document.getElementById("btn-pwa-sleep-plus10");
      const plus10Quick = document.getElementById("btn-pwa-listen-sleep-plus10-quick");
      const plus10Cin = document.getElementById("btn-pwa-cinema-sleep-plus10");
      const quickPill = document.getElementById("pwa-listen-sleep-quick-pill");

      let txt = "🌙 Hẹn giờ tắt: Đang tắt (chọn 15p–90p hoặc Hết chương)";
      let shortTxt = "";
      let active = false;

      if (this._sleepMode === "chapter") {
        active = true;
        txt = `🌙 Hẹn tắt: Dừng êm cuối Ch.${this._sleepTargetChapterNum || "hiện tại"}`;
        shortTxt = `🌙 Hết Ch.${this._sleepTargetChapterNum || ""}`;
      } else if (this._sleepMode === "mins" && this._sleepDeadlineMs > 0) {
        active = true;
        const remSec = Math.max(0, Math.ceil((this._sleepDeadlineMs - Date.now()) / 1000));
        txt = `🌙 Hẹn giờ tắt: còn ${fmtMMSS(remSec)} (dừng êm cuối câu · wall-clock)`;
        shortTxt = `🌙 ${fmtMMSS(remSec)}`;
      }

      if (aoEl) aoEl.textContent = txt;
      if (cinAoEl) cinAoEl.textContent = txt;
      if (cinPill) { cinPill.hidden = !active; cinPill.textContent = shortTxt; }
      if (listenBadge) { listenBadge.hidden = !active; listenBadge.textContent = shortTxt; }
      if (quickPill) { quickPill.hidden = !active; quickPill.textContent = shortTxt; }
      if (plus10Listen) plus10Listen.hidden = !active;
      if (plus10Quick) plus10Quick.hidden = !active;
      if (plus10Cin) plus10Cin.hidden = !active;
    },

    checkSleepDeadline(curSec, source) {
      const audio = document.getElementById("pwa-audio");
      if (!audio) return;
      this.updateSleepCountdownUI();
      if (this._sleepMode === "off") return;

      // Case 1: "Hết chương" inside a 6-chapter `.akisession` -> MUST stop at segments[cur].end_ms, NOT end of 100m pack!
      if (this._sleepMode === "chapter") {
        if (this._activePocketSession && Array.isArray(this._activePocketSession.segments)) {
          const targetCh = this._sleepTargetChapterNum || this._pocketLastReportedChapter;
          const seg = this._activePocketSession.segments.find((s) => Number(s.chapter) === Number(targetCh));
          if (seg) {
            const endSec = Number(seg.end_ms != null ? seg.end_ms / 1000 : seg.end_sec || 0);
            if (endSec > 0 && curSec >= endSec - 0.12) {
              this._executeCleanSleepStop(audio, `🌙 Đã dừng êm đúng cuối Ch.${targetCh} trong Gói bỏ túi.`);
            }
          }
        }
        return;
      }

      // Case 2: Wall-clock countdown deadline (`15p / 30p / 45p / 60p / 90p`)
      if (this._sleepMode === "mins" && this._sleepDeadlineMs > 0) {
        if (Date.now() < this._sleepDeadlineMs) return;
        if (audio.paused) return; // paused (e.g. phone call); cleared automatically on next manual Play!

        const app = this.getApp();
        const timings = this._activePocketSession
          ? (this._activePocketSession.line_timings || [])
          : ((app && app.activeUnpacked && app.activeUnpacked.chapter && app.activeUnpacked.chapter.line_timings) || []);
        if (this._pendingSentenceStopEndSec == null) {
          const rawEnd = global.AkiV54Sub3
            ? global.AkiV54Sub3.getActiveLineEndSec(timings, curSec)
            : (curSec + 0.4);
          this._pendingSentenceStopEndSec = Math.min(rawEnd, curSec + 12.0);
        }
        // V54.6 Lockscreen Safety Ceiling: if wall-clock exceeded deadline by >= 12s (e.g. missing line_timings), stop immediately!
        if (Date.now() >= this._sleepDeadlineMs + 12000 || curSec >= this._pendingSentenceStopEndSec - 0.08 || source === "ended") {
          this._executeCleanSleepStop(audio, "🌙 Đã hết hẹn giờ — tự dừng êm đúng cuối câu (đã lưu Mốc Ngủ).");
        }
      }
    },

    _executeCleanSleepStop(audio, msg) {
      const app = this.getApp();
      this.saveSleepMark("sleep_stop");
      this._sleepMode = "off";
      this._sleepDeadlineMs = 0;
      this._sleepTargetChapterNum = 0;
      this._pendingSentenceStopEndSec = null;
      window.clearTimeout(this._sleepFgTimer);
      if (app) app.sleepUntilChapterEnd = false;
      const sel1 = document.getElementById("pwa-sleep");
      const sel2 = document.getElementById("pwa-cinema-sleep");
      const sel3 = document.getElementById("pwa-listen-sleep-quick");
      if (sel1) sel1.value = "0";
      if (sel2) sel2.value = "0";
      if (sel3) sel3.value = "0";
      audio.pause();
      this.updateSleepCountdownUI();
      app?.recordProgress?.(false);
      global.AkiV545?.recordCursor?.("sleep_stop");
      app?.toast?.(msg);
    },

    bindAudioOnlyAndSleepTimer() {
      const toggle = () => this.setAudioOnlyMode(!this.audioOnlyMode);
      document.getElementById("btn-pwa-audio-only")?.addEventListener("click", toggle);
      document.getElementById("btn-pwa-cinema-audio-only")?.addEventListener("click", toggle);
      document.getElementById("btn-pwa-exit-audio-only")?.addEventListener("click", () => this.setAudioOnlyMode(false));
      document.getElementById("btn-pwa-cinema-exit-ao")?.addEventListener("click", () => this.setAudioOnlyMode(false));
      document.getElementById("btn-pwa-sleep-plus10")?.addEventListener("click", () => this.extendSleepTimer(10));
      document.getElementById("btn-pwa-listen-sleep-plus10-quick")?.addEventListener("click", () => this.extendSleepTimer(10));
      document.getElementById("btn-pwa-cinema-sleep-plus10")?.addEventListener("click", () => this.extendSleepTimer(10));
      document.getElementById("pwa-cinema-sleep")?.addEventListener("change", (e) => this.setSleepMode(e.target.value));
      document.getElementById("pwa-listen-sleep-quick")?.addEventListener("change", (e) => this.setSleepMode(e.target.value));
      document.getElementById("btn-pwa-pocket-quick")?.addEventListener("click", () => this.openBestPocketSessionForCurrentChapter());
      document.getElementById("btn-pwa-cinema-pocket")?.addEventListener("click", () => this.openBestPocketSessionForCurrentChapter());

      const audio = document.getElementById("pwa-audio");
      if (audio) {
        // Track B.5 edge case: if interrupted by phone call past sleepDeadlineMs, next manual Play clears expired timer!
        audio.addEventListener("play", () => {
          if (this._sleepMode === "mins" && this._sleepDeadlineMs > 0 && Date.now() >= this._sleepDeadlineMs) {
            this.setSleepMode("0");
            this.getApp()?.toast?.("🌙 Hẹn giờ cũ đã quá hạn lúc tạm dừng — đã tự hủy để bạn tiếp tục nghe.");
          }
        });
        audio.addEventListener("playing", () => this.checkSleepDeadline(Number(audio.currentTime || 0), "playing"));
        audio.addEventListener("pause", () => this.checkSleepDeadline(Number(audio.currentTime || 0), "pause"));
        audio.addEventListener("ended", () => this.checkSleepDeadline(Number(audio.currentTime || 0), "ended"));
        audio.addEventListener("timeupdate", () => {
          const cur = Number(audio.currentTime || 0);
          this.onTimeUpdate(cur, Number(audio.duration || 0));
        });
      }
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden && audio) this.checkSleepDeadline(Number(audio.currentTime || 0), "visibilitychange");
      });
      window.addEventListener("pageshow", () => {
        if (audio) this.checkSleepDeadline(Number(audio.currentTime || 0), "pageshow");
      });
    },

    onTimeUpdate(curSec, durSec) {
      if (this._activePocketSession) {
        this.syncPocketSessionPosition(curSec);
      }
      if (!this.audioOnlyMode && !document.hidden) {
        this.updateCinemaThreeLine(curSec, false);
      }
      this.checkSleepDeadline(curSec, "timeupdate");
    },

    // === V54.5 Track B.4 — Continuous 6-Chapter Audio Session (~100-105m) via Low-Memory ZIP_STORED Blob.slice ===
    bindPocketSessionButton() {
      const btn = document.getElementById("btn-pwa-pocket-session");
      btn?.addEventListener("click", async () => {
        await this.openBestPocketSessionForCurrentChapter();
      });
    },

    getAvailablePocketSessions() {
      const app = this.getApp();
      const bid = app?.getActiveBookId?.() || "";
      const books = (app && app.libraryIndex && app.libraryIndex.books) || [];
      const b = books.find((x) => x.book_id === bid) || books[0];
      return (b && Array.isArray(b.pocket_sessions)) ? b.pocket_sessions : [];
    },

    updatePocketButtonLabel() {
      const btn = document.getElementById("btn-pwa-pocket-quick");
      const st = document.getElementById("pwa-pocket-quick-sub");
      if (!btn) return;
      const curCh = this.getCurrentChapterNumber();
      const sessions = this.getAvailablePocketSessions();
      if (this._activePocketSession) {
        const chs = this._activePocketSession.chapters || [];
        btn.textContent = `📦 Đang phát Gói bỏ túi Ch.${chs[0]}–${chs[chs.length - 1]}`;
        btn.classList.add("is-active");
        if (st) st.textContent = `✓ Đang nghe liền ${chs.length} chương (${Math.round(this._activePocketSession.duration_min || 0)}p · 1 file M4A · tắt màn hình không ngắt giữa chương)`;
        return;
      }
      btn.classList.remove("is-active");
      const matched = sessions.find((s) => Array.isArray(s.chapters) && s.chapters.includes(curCh)) || sessions[0];
      if (matched && Array.isArray(matched.chapters) && matched.chapters.length) {
        btn.textContent = `📦 Gói bỏ túi Ch.${matched.chapters[0]}–${matched.chapters[matched.chapters.length - 1]} (${Math.round(matched.duration_min || 0)}p)`;
        if (st) st.textContent = `Bấm 1 chạm để nghe liền ${matched.chapters.length} chương khi tắt màn hình iPhone/Tablet + chọn 🌙 Hẹn tắt ngay bên cạnh.`;
      } else {
        btn.textContent = "📦 Gói bỏ túi 6 ch (~100p · Tắt màn hình)";
        if (st) st.textContent = "Ghép 6 chương liên tục thành 1 file M4A để tắt màn hình nghe không bị ngắt giữa chương (bấm Đồng bộ để tải danh sách).";
      }
    },

    async openBestPocketSessionForCurrentChapter() {
      const app = this.getApp();
      const sessions = this.getAvailablePocketSessions();
      if (!sessions.length) {
        app?.toast?.("Chưa có Gói bỏ túi 6 chương (~100p) — hãy bấm Đồng bộ 1 lần để nạp danh sách từ Drive 5TB.");
        return false;
      }
      const curCh = this.getCurrentChapterNumber();
      const curAudio = document.getElementById("pwa-audio");
      const curLocalSec = (!this._activePocketSession && curAudio) ? Number(curAudio.currentTime || 0) : 0;
      const matched = sessions.find((s) => Array.isArray(s.chapters) && s.chapters.includes(curCh)) || sessions[0];
      const ok = await this.loadPocketSession(matched, curCh, curLocalSec);
      this.updatePocketButtonLabel();
      return ok;
    },

    async loadPocketSession(sessMeta, startChapterNum, localSecOffset) {
      const app = this.getApp();
      if (!sessMeta || !app) return false;
      const packFid = sessMeta.pack_file_id || "";
      const packSha = sessMeta.pack_sha256 || "";
      try {
        app.toast(`📦 Đang mở Gói bỏ túi Ch.${sessMeta.chapters[0]}..${sessMeta.chapters[sessMeta.chapters.length - 1]} (${Math.round(sessMeta.duration_min || 0)}p)…`);
        let packBlob = null;
        const cache = await caches.open("aki-akichap-offline-v1");
        const cacheKey = `./_offline/pocket/${encodeURIComponent(sessMeta.session_id)}`;
        const cachedResp = await cache.match(cacheKey);
        if (cachedResp) {
          const cachedSha = cachedResp.headers.get("X-AKI-Pack-SHA256") || "";
          if (!packSha || cachedSha === packSha) {
            packBlob = await cachedResp.blob();
          }
        }
        if (!packBlob) {
          const url = packFid
            ? `${app.cfg.apiBase}/drive/v3/files/${encodeURIComponent(packFid)}?alt=media`
            : (sessMeta.pack_url || "");
          if (!url) throw new Error("Gói bỏ túi chưa có file_id trên Drive.");
          if (url.startsWith("https://www.googleapis.com") && !app.hasValidDriveToken()) {
            const ok = await app.connectGoogleDrive({ skipPostActions: true });
            if (!ok) return false;
          }
          const headers = app.accessToken ? { Authorization: "Bearer " + app.accessToken } : {};
          const resp = await fetch(url, { headers });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const rawBlob = await resp.blob();
          try {
            await cache.put(cacheKey, new Response(rawBlob, {
              headers: { "Content-Type": "application/zip", "X-AKI-Pack-SHA256": packSha },
            }));
          } catch (_) {}
          packBlob = rawBlob;
        }

        // Low-memory ZIP_STORED parser (reads EOCD + 30-byte Local File Header -> Blob.slice, NO 90MB unzipSync copy!)
        const entries = await parseStoredZipFromBlob(packBlob);
        const manEntry = entries["session_manifest.json"];
        const audEntry = entries["session_audio.m4a"];
        if (!manEntry || !audEntry) throw new Error("Gói .akisession thiếu manifest hoặc audio.");
        if (manEntry.method !== 0 || audEntry.method !== 0) {
          throw new Error("Gói .akisession không phải định dạng ZIP_STORED.");
        }

        // Verify MP4 `ftyp` header magic on sliced audio region before handing to <audio>!
        const magicBuf = await packBlob.slice(audEntry.dataStart, audEntry.dataStart + 12).arrayBuffer();
        const magicTag = new TextDecoder("ascii").decode(new Uint8Array(magicBuf, 4, 4));
        if (magicTag !== "ftyp") {
          throw new Error(`Audio trong .akisession sai header MP4 (gặp '${magicTag}' thay vì 'ftyp').`);
        }

        const manText = await packBlob.slice(manEntry.dataStart, manEntry.dataStart + manEntry.compSize).text();
        const manifest = JSON.parse(manText);
        const audioSliceBlob = packBlob.slice(audEntry.dataStart, audEntry.dataStart + audEntry.compSize, "audio/mp4");

        if (this._pocketAudioBlobUrl) {
          try { URL.revokeObjectURL(this._pocketAudioBlobUrl); } catch (_) {}
        }
        this._pocketAudioBlobUrl = URL.createObjectURL(audioSliceBlob);
        this._activePocketSession = manifest;
        this._pocketLastReportedChapter = -1;

        if (global.AkiV54Sub3) {
          this._sub3Chunks = global.AkiV54Sub3.buildChunks(manifest.line_timings || [], [], { targetWords: 18, maxWords: 22 });
          this._lastSub3ChunkIdx = -1;
        }

        const audio = document.getElementById("pwa-audio");
        if (audio) {
          audio.src = this._pocketAudioBlobUrl;
          audio.playbackRate = app.playbackRate || 1.0;
          audio.load();
          this.setAudioOnlyMode(true);
          const targetCh = Number(startChapterNum || (manifest.chapters && manifest.chapters[0]) || 0);
          const jumped = this.seekToChapter(targetCh, localSecOffset || 0);
          if (this._sleepMode === "chapter") this._sleepTargetChapterNum = jumped || targetCh;
          const label = document.getElementById("pwa-ao-chapter-label");
          if (label) {
            label.textContent = `📦 Gói bỏ túi 6 chương: Ch.${manifest.chapters[0]}–Ch.${manifest.chapters[manifest.chapters.length - 1]} (${Math.round(manifest.duration_min || 0)} phút · 1 file M4A +faststart)`;
          }
          await audio.play().catch(() => {});
          app.toast(`🎧 Đã mở Gói bỏ túi từ Ch.${jumped || targetCh} (${Math.round(manifest.duration_min || 0)}p · khóa màn hình mượt hơn)!`);
        }
        return true;
      } catch (err) {
        app.toast("Lỗi mở Gói bỏ túi: " + (err && err.message || err));
        return false;
      }
    },

    seekToChapter(chapterNum, localSecOffset) {
      const man = this._activePocketSession;
      if (!man || !Array.isArray(man.segments)) return 0;
      const seg = man.segments.find((s) => Number(s.chapter) === Number(chapterNum)) || man.segments[0];
      if (!seg) return 0;
      const audio = document.getElementById("pwa-audio");
      const targetSec = Number(seg.start_sec || 0) + Math.max(0, Number(localSecOffset || 0));
      if (audio) audio.currentTime = targetSec;
      this.syncPocketSessionPosition(targetSec);
      return Number(seg.chapter);
    },

    syncPocketSessionPosition(curSec) {
      const man = this._activePocketSession;
      if (!man || !Array.isArray(man.segments)) return;
      const seg = man.segments.find((s) => curSec >= Number(s.start_sec) - 0.1 && curSec < Number(s.end_sec)) || man.segments[man.segments.length - 1];
      if (!seg) return;
      const chNum = Number(seg.chapter);
      if (chNum !== this._pocketLastReportedChapter) {
        this._pocketLastReportedChapter = chNum;
        const titleEl = document.getElementById("pwa-listen-title");
        if (titleEl) titleEl.textContent = `📦 Ch.${chNum} · ${seg.chapter_title || ""}`;
        const app = this.getApp();
        if (app && app.activeChapterMeta && app.activeChapterMeta.chapter) {
          app.activeChapterMeta.chapter = Object.assign({}, app.activeChapterMeta.chapter, { chapter_number: chNum, chapter_title: seg.chapter_title });
        }
        if (app && app.activeChapterMeta) {
          app.activeChapterMeta = Object.assign({}, app.activeChapterMeta, { chapter_number: chNum, chapter_title: seg.chapter_title });
        }
        if (app) app.activeReadChapterNum = chNum;
        this.updatePocketButtonLabel();
      }
    },

    exitPocketSession() {
      this._activePocketSession = null;
      this._pocketLastReportedChapter = -1;
      if (this._pocketAudioBlobUrl) {
        try { URL.revokeObjectURL(this._pocketAudioBlobUrl); } catch (_) {}
        this._pocketAudioBlobUrl = "";
      }
    },

    // Expose parser for automated E2E / unit verification!
    _parseStoredZipFromBlob: parseStoredZipFromBlob,
  };

  global.AkiV54Player = AkiV54Player;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => AkiV54Player.init());
  } else {
    AkiV54Player.init();
  }
})(window);
