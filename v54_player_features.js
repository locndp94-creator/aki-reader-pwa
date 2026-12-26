/* AKI Reader V54.0A + V54.0B — Cloud PWA Display, 3-Line Cinema (0 CLS), Audio-Only, Continuous Session & 60m Idle Auto-Off
 * Strictly CSP 'self', zero CDN, zero audio.volume fade-out on iOS, zero visibilitychange idle reset.
 */
(function (global) {
  "use strict";

  const IDLE_LIMIT_MS_DEFAULT = 60 * 60 * 1000; // 60 continuous minutes without genuine user interaction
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

  const AkiV54Player = {
    artCoverMode: false,
    ambientBlurOn: false,
    audioOnlyMode: false,
    _sub3Chunks: [],
    _lastSub3ChunkIdx: -1,
    _lastUserTouchAt: Date.now(),
    _idleLimitMs: IDLE_LIMIT_MS_DEFAULT,
    _pendingSentenceStopEndSec: null,
    _isAutoChapterTransition: false,
    _wakeLockSentinel: null,
    _activePocketSession: null,
    _pocketAudioBlobUrl: "",
    _pocketLastReportedChapter: -1,
    _inited: false,

    init() {
      if (this._inited) return;
      this._inited = true;

      // Load saved preferences (default: contain=true, ambientBlur=false on iOS/mobile)
      this.artCoverMode = localStorage.getItem("aki_v54_art_cover") === "1";
      this.ambientBlurOn = IS_IOS ? (localStorage.getItem("aki_v54_ambient_blur") === "1") : (localStorage.getItem("aki_v54_ambient_blur") === "1");
      this.audioOnlyMode = localStorage.getItem("aki_v54_audio_only") === "1";

      this.bindDisplayToggles();
      this.bindViewportTelemetry();
      this.bindCinemaSub3Clicks();
      this.bindAudioOnlyAndIdleGuard();
      this.bindPocketSessionButton();

      this.applyDisplayClasses();
      this.applyAudioOnlyUI();
    },

    getApp() {
      return global.AkiCloudPWA || null;
    },

    bindDisplayToggles() {
      const btnFit = document.getElementById("btn-pwa-art-fit");
      const btnBlur = document.getElementById("btn-pwa-art-blur");
      btnFit?.addEventListener("click", () => {
        this.markGenuineInteraction("ui_art_fit");
        this.artCoverMode = !this.artCoverMode;
        localStorage.setItem("aki_v54_art_cover", this.artCoverMode ? "1" : "0");
        this.applyDisplayClasses();
        this.getApp()?.toast?.(this.artCoverMode ? "🖼 Tràn khung (Cover)" : "⛶ Khít tranh (100% không cắt)");
      });
      btnBlur?.addEventListener("click", () => {
        this.markGenuineInteraction("ui_art_blur");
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
      if (btnBlur) {
        btnBlur.classList.toggle("is-active", this.ambientBlurOn);
      }
    },

    syncBlurBgFromListenImg(srcOverride) {
      const img = document.getElementById("pwa-listen-img");
      const blur = document.getElementById("pwa-listen-art-blur");
      if (!blur) return;
      const src = srcOverride || (img && img.src) || "";
      if (this.ambientBlurOn && src) {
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

    // === M04: Zero-CLS 3-Line Cinema Subtitle ===
    bindCinemaSub3Clicks() {
      const prevBtn = document.getElementById("pwa-cinema-line-prev");
      const nextBtn = document.getElementById("pwa-cinema-line-next");
      const seekFromBtn = (btn) => {
        if (!btn || btn.disabled) return;
        const sec = Number(btn.dataset.seekSec);
        if (!Number.isFinite(sec) || sec < 0) return;
        this.markGenuineInteraction("cinema_sub3_seek");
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

    // === M05 & M07: Audio-Only Mode + 60-Minute Inactivity Auto-Off ===
    markGenuineInteraction(source) {
      if (this._isAutoChapterTransition) return;
      this._lastUserTouchAt = Date.now();
      this._pendingSentenceStopEndSec = null;
    },

    async releaseWakeLock() {
      try {
        if (this._wakeLockSentinel) {
          await this._wakeLockSentinel.release();
          this._wakeLockSentinel = null;
        }
      } catch (_) {}
    },

    setAudioOnlyMode(on) {
      const next = Boolean(on);
      this.audioOnlyMode = next;
      localStorage.setItem("aki_v54_audio_only", next ? "1" : "0");
      const app = this.getApp();
      if (app) {
        app.audioOnlyMode = next;
        if (next) {
          // Stop WebGL 2.5D Depth, Ken Burns, word-loop rAF & force pure <audio> bypass
          try { app._depthRenderer?.stop?.(); } catch (_) {}
          try { app.stopPwaWordLoop?.(); } catch (_) {}
          const eqSel = document.getElementById("pwa-eq");
          const ambSel = document.getElementById("pwa-ambient");
          if (eqSel && eqSel.value !== "standard") { eqSel.value = "standard"; eqSel.dispatchEvent(new Event("change")); }
          if (ambSel && ambSel.value !== "off") { ambSel.value = "off"; ambSel.dispatchEvent(new Event("change")); }
          this.releaseWakeLock();
        } else {
          // Restore artwork cleanly for current audio timestamp
          const audio = document.getElementById("pwa-audio");
          if (audio) {
            app.syncListenPanel?.(Number(audio.currentTime || 0), Number(audio.duration || 0), true);
            if (!audio.paused) app.startPwaWordLoop?.(audio);
          }
        }
      }
      this.applyAudioOnlyUI();
      app?.toast?.(next
        ? "🎧 Đã bật Chỉ phát âm thanh (tắt ảnh/WebGL, khóa màn hình vẫn phát; tự dừng cuối câu sau 60 phút không chạm)."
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

    bindAudioOnlyAndIdleGuard() {
      const toggle = () => {
        this.markGenuineInteraction("audio_only_toggle");
        this.setAudioOnlyMode(!this.audioOnlyMode);
      };
      document.getElementById("btn-pwa-audio-only")?.addEventListener("click", toggle);
      document.getElementById("btn-pwa-cinema-audio-only")?.addEventListener("click", toggle);
      document.getElementById("btn-pwa-exit-audio-only")?.addEventListener("click", () => {
        this.markGenuineInteraction("audio_only_exit");
        this.setAudioOnlyMode(false);
      });
      document.getElementById("btn-pwa-cinema-exit-ao")?.addEventListener("click", () => {
        this.markGenuineInteraction("audio_only_exit");
        this.setAudioOnlyMode(false);
      });

      // Genuine user interaction listeners ONLY — NEVER reset on visibilitychange!
      ["pointerdown", "touchstart", "keydown"].forEach((evName) => {
        window.addEventListener(evName, () => this.markGenuineInteraction(evName), { passive: true, capture: true });
      });

      // Hook MediaSession explicit lockscreen actions (when user actively skips/seeks on lockscreen)
      const audio = document.getElementById("pwa-audio");
      if (audio) {
        audio.addEventListener("timeupdate", () => {
          const cur = Number(audio.currentTime || 0);
          this.onTimeUpdate(cur, Number(audio.duration || 0));
        });
      }
    },

    onTimeUpdate(curSec, durSec) {
      // 1. Update 3-line Cinema subtitle & Pocket Session chapter tracking
      if (this._activePocketSession) {
        this.syncPocketSessionPosition(curSec);
      }
      if (!this.audioOnlyMode) {
        this.updateCinemaThreeLine(curSec, false);
      }

      // 2. Check 60-minute continuous inactivity auto-off (wall-clock inside ontimeupdate, ZERO setTimeout reliance, ZERO volume fade!)
      const audio = document.getElementById("pwa-audio");
      if (!audio || audio.paused) return;
      const idleMs = Date.now() - this._lastUserTouchAt;
      const remSec = Math.max(0, Math.ceil((this._idleLimitMs - idleMs) / 1000));
      const remText = `⏱ Tự tắt cuối câu sau ${fmtMMSS(remSec)} không chạm (best-effort PWA nền)`;
      const aoEl = document.getElementById("pwa-ao-idle-status");
      const cinAoEl = document.getElementById("pwa-cinema-ao-idle");
      const cinPill = document.getElementById("pwa-cinema-idle-pill");
      if (aoEl) aoEl.textContent = remText;
      if (cinAoEl) cinAoEl.textContent = remText;
      if (cinPill) {
        cinPill.hidden = !this.audioOnlyMode && remSec > 900;
        cinPill.textContent = `⏱ ${fmtMMSS(remSec)}`;
      }

      if (idleMs >= this._idleLimitMs) {
        const app = this.getApp();
        const timings = this._activePocketSession
          ? (this._activePocketSession.line_timings || [])
          : ((app && app.activeUnpacked && app.activeUnpacked.chapter && app.activeUnpacked.chapter.line_timings) || []);
        if (this._pendingSentenceStopEndSec == null) {
          const rawEnd = global.AkiV54Sub3
            ? global.AkiV54Sub3.getActiveLineEndSec(timings, curSec)
            : (curSec + 0.5);
          // Clamp so even a very long line stops gracefully within <= 12s
          this._pendingSentenceStopEndSec = Math.min(rawEnd, curSec + 12.0);
        }
        if (curSec >= this._pendingSentenceStopEndSec - 0.08) {
          // Save sleep mark before pausing cleanly at sentence end!
          try {
            localStorage.setItem("aki_pwa_sleep_mark", JSON.stringify({
              book_id: app?.getActiveBookId?.() || "",
              chapter: app?.activeChapter?.chapter_number || 0,
              sec: Math.max(0, curSec - 5),
              saved_at: new Date().toISOString(),
            }));
            const btnSleepMark = document.getElementById("btn-pwa-sleep-mark");
            if (btnSleepMark) btnSleepMark.hidden = false;
          } catch (_) {}
          this._pendingSentenceStopEndSec = null;
          audio.pause();
          app?.recordProgress?.(false);
          app?.toast?.("🌙 Đã tự dừng êm cuối câu sau 60 phút không tương tác.");
        }
      }
    },

    // === M06: Continuous Audio Session ("Gói bỏ túi" 3-5 chapters ≈ 60-90 min) + seekToChapter(ch) ===
    bindPocketSessionButton() {
      const btn = document.getElementById("btn-pwa-pocket-session");
      btn?.addEventListener("click", async () => {
        this.markGenuineInteraction("pocket_session_btn");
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

    async openBestPocketSessionForCurrentChapter() {
      const app = this.getApp();
      const sessions = this.getAvailablePocketSessions();
      if (!sessions.length) {
        app?.toast?.("Chưa có Gói bỏ túi (3–5 chương liên tục) cho sách này — hãy đồng bộ Drive sau khi PC đóng gói.");
        return false;
      }
      const curCh = Number((app && app.activeChapter && app.activeChapter.chapter_number) || 0);
      const matched = sessions.find((s) => Array.isArray(s.chapters) && s.chapters.includes(curCh)) || sessions[0];
      return await this.loadPocketSession(matched, curCh);
    },

    async loadPocketSession(sessMeta, startChapterNum) {
      const app = this.getApp();
      if (!sessMeta || !app) return false;
      const packFid = sessMeta.pack_file_id || "";
      const packSha = sessMeta.pack_sha256 || "";
      const cacheKey = `pocket_session::${sessMeta.session_id}`;
      try {
        app.toast(`📦 Đang mở Gói bỏ túi Ch.${sessMeta.chapters[0]}..${sessMeta.chapters[sessMeta.chapters.length - 1]} (${Math.round(sessMeta.duration_min || 0)}p)…`);
        let arrayBuf = null;
        // 1. Check CacheStorage / OPFS first
        const cache = await caches.open("aki-akichap-offline-v1");
        const cachedResp = await cache.match(`./_offline/pocket/${encodeURIComponent(sessMeta.session_id)}`);
        if (cachedResp) {
          const cachedSha = cachedResp.headers.get("X-AKI-Pack-SHA256") || "";
          if (!packSha || cachedSha === packSha) {
            arrayBuf = await cachedResp.arrayBuffer();
          }
        }
        // 2. Fetch from Drive if not cached or invalidated by chapter hash change
        if (!arrayBuf) {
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
          arrayBuf = await resp.arrayBuffer();
          try {
            const toCache = new Response(arrayBuf.slice(0), {
              headers: { "Content-Type": "application/zip", "X-AKI-Pack-SHA256": packSha },
            });
            await cache.put(`./_offline/pocket/${encodeURIComponent(sessMeta.session_id)}`, toCache);
          } catch (_) {}
        }

        // Unpack ZIP_STORED .akisession via fflate
        const entries = global.fflate.unzipSync(new Uint8Array(arrayBuf));
        const manBytes = entries["session_manifest.json"];
        const audBytes = entries["session_audio.m4a"];
        if (!manBytes || !audBytes) throw new Error("Gói .akisession thiếu manifest hoặc audio.");
        const manifest = JSON.parse(new TextDecoder("utf-8").decode(manBytes));
        if (this._pocketAudioBlobUrl) {
          try { URL.revokeObjectURL(this._pocketAudioBlobUrl); } catch (_) {}
        }
        this._pocketAudioBlobUrl = URL.createObjectURL(new Blob([audBytes], { type: "audio/mp4" }));
        this._activePocketSession = manifest;
        this._pocketLastReportedChapter = -1;

        // Build 3-line subtitle chunks for the continuous session too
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
          const jumped = this.seekToChapter(targetCh);
          const label = document.getElementById("pwa-ao-chapter-label");
          if (label) {
            label.textContent = `📦 Gói bỏ túi liên tục: Ch.${manifest.chapters[0]}–Ch.${manifest.chapters[manifest.chapters.length - 1]} (${manifest.duration_min} phút · 1 file M4A không ngắt mạch)`;
          }
          await audio.play().catch(() => {});
          app.toast(`🎧 Đang phát Gói bỏ túi từ Ch.${jumped || targetCh} (khóa màn hình không ngắt giữa chương)!`);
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
        if (app && app.activeChapter) {
          app.activeChapter = Object.assign({}, app.activeChapter, { chapter_number: chNum, chapter_title: seg.chapter_title });
        }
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
  };

  global.AkiV54Player = AkiV54Player;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => AkiV54Player.init());
  } else {
    AkiV54Player.init();
  }
})(window);
