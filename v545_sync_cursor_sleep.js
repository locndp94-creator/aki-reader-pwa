/* AKI Reader V54.5 — Startup Self-Test, 3-Tier Smart Delta Sync (< 1.5s Fast Resume),
 * Anti-Rollback Cursor (rev + device_id + >=5s active play), Offline Conflict Chooser,
 * Safe iOS Auto-Resume Card, One Story Cursor (Read <-> Listen <-> Cinema), Smart TOC & 3-Device Quality Guide.
 * Strictly CSP 'self', zero CDN, zero refactor of legacy app.js.
 */
(function (global) {
  "use strict";

  const BUILD_INFO_FALLBACK = {
    app_version: "V54.6",
    schema_version: "cursor.v2",
    build_hash: "v546-20261227-fix-voice",
    gcp_project_number: "64075694030",
  };
  const LS_CURSOR_KEY = "aki_v545_story_cursor_v2";
  const LS_REV_KEY = "aki_v545_sync_revs";
  const LS_PENDING_KEY = "aki_v545_pending_push";
  const LS_DEVICE_ID_KEY = "aki_v545_device_id";
  const PROGRESS_FILE_NAME = "progress_latest.json";

  function getOrCreateDeviceId() {
    let id = localStorage.getItem(LS_DEVICE_ID_KEY) || "";
    if (!id) {
      id = "dev_" + Math.random().toString(36).slice(2, 10) + "_" + Date.now().toString(36);
      localStorage.setItem(LS_DEVICE_ID_KEY, id);
    }
    return id;
  }

  function fmtMMSS(sec) {
    const s = Math.max(0, Math.floor(Number(sec || 0)));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function readJsonLS(k, fallback) {
    try {
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJsonLS(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (_) {}
  }

  const AkiV545 = {
    buildInfo: Object.assign({}, BUILD_INFO_FALLBACK),
    deviceId: getOrCreateDeviceId(),
    remotePulledOk: false,
    activePlaySec: 0,
    userMovedCursor: false,
    localDirty: false,
    lastSyncedRev: 0,
    cursorsByBook: readJsonLS(LS_CURSOR_KEY, {}),
    cachedRevs: readJsonLS(LS_REV_KEY, {}),
    _inited: false,
    _syncingNow: false,
    _lastAudioTickMs: 0,
    _inCursorTabSync: false,
    _openingChapterLock: false,

    getLoadedMediaChapterNum(app) {
      if (!app) return 0;
      if (global.AkiV54Player && global.AkiV54Player._activePocketSession && Number(global.AkiV54Player._pocketLastReportedChapter || 0) > 0) {
        return Number(global.AkiV54Player._pocketLastReportedChapter);
      }
      return Number(
        (app.activeUnpacked && app.activeUnpacked.chapter && app.activeUnpacked.chapter.chapter_number) ||
        (app.activeChapterMeta && app.activeChapterMeta.chapter && app.activeChapterMeta.chapter.chapter_number) ||
        (app.activeChapterMeta && app.activeChapterMeta.chapter_number) ||
        (app.activeChapter && app.activeChapter.chapter_number) ||
        0
      );
    },

    getApp() {
      return global.AkiPWA || global.AkiCloudPWA || null;
    },

    async init() {
      if (this._inited) return;
      this._inited = true;

      this.injectStyles();
      await this.loadBuildInfo();
      this.updateVersionBadge();
      this.injectBuildAndGuideCard();
      this.wireOneStoryCursor();
      this.wireSmartSyncOverride();
      this.wireAntiRollbackTrackers();
      this.wireSmartTocObserver();

      // Run Startup Self-Test after deferred scripts settle
      window.setTimeout(() => this.runStartupSelfTest(), 350);

      // Fast Resume on tab return (non-blocking < 1.5s)
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden && this.getApp()?.hasValidDriveToken?.()) {
          this.fastResumeSync("visibility_return").catch(() => {});
        }
      });
    },

    injectStyles() {
      if (document.getElementById("v545-styles")) return;
      const st = document.createElement("style");
      st.id = "v545-styles";
      st.textContent = [
        "#v545-selftest-banner{background:#991b1b;color:#fff;padding:10px 14px;font-size:13px;font-weight:700;border-bottom:2px solid #fca5a5;}",
        "#v545-auto-resume-card{margin:8px 12px;padding:10px 14px;border-radius:12px;background:linear-gradient(135deg,rgba(245,158,11,.18),rgba(37,99,235,.16));border:1px solid rgba(245,158,11,.55);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;}",
        ".v545-para-flash{background:rgba(245,158,11,.28) !important;border-radius:6px;transition:background 1.8s ease;}",
        ".v545-toc-pills{display:inline-flex;gap:4px;margin-left:6px;font-size:11px;vertical-align:middle;}",
        ".v545-pill{padding:1px 6px;border-radius:999px;font-weight:700;background:rgba(148,163,184,.18);}",
        ".v545-pill.done{background:rgba(16,185,129,.22);color:#34d399;}",
        ".v545-pill.active{background:rgba(245,158,11,.25);color:#fbbf24;}",
        ".v545-pill.off{background:rgba(59,130,246,.22);color:#60a5fa;}",
        "#v545-conflict-modal{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.68);display:flex;align-items:center;justify-content:center;padding:16px;}",
        "#v545-conflict-box{max-width:460px;width:100%;background:#131b2c;color:#f8fafc;border:1px solid #f59e0b;border-radius:14px;padding:18px;box-shadow:0 20px 50px rgba(0,0,0,.5);}",
      ].join("\n");
      document.head.appendChild(st);
    },

    async loadBuildInfo() {
      try {
        const r = await fetch("./build_info.json", { cache: "no-store" });
        if (r.ok) {
          const d = await r.json();
          if (d && d.build_hash) this.buildInfo = Object.assign({}, BUILD_INFO_FALLBACK, d);
        }
      } catch (_) {}
    },

    updateVersionBadge() {
      const sub = document.querySelector(".brand small, .brand-sub, .pwa-ver");
      if (sub && sub.textContent && sub.textContent.includes("V54")) {
        sub.textContent = this.buildInfo.app_version || "V54.5";
      }
      document.querySelectorAll(".brand-ver, [data-aki-ver]").forEach((el) => {
        el.textContent = this.buildInfo.app_version || "V54.5";
      });
    },

    // === Track B.1: Visible Startup Self-Test (NEVER die silently!) ===
    runStartupSelfTest() {
      const issues = [];
      const app = this.getApp();
      if (!app) issues.push("window.AkiPWA chưa khởi tạo");
      if (!global.AkiV54Auth || !global.AkiV54Auth.getApp || !global.AkiV54Auth.getApp()) {
        issues.push("OAuth Broker hook (v54_auth_migration) mất kết nối tới AkiPWA");
      }
      if (!global.AkiV54Player || !global.AkiV54Player.getApp || !global.AkiV54Player.getApp()) {
        issues.push("Pocket/Sleep Player hook (v54_player_features) mất kết nối tới AkiPWA");
      }
      if (!document.getElementById("pwa-audio")) {
        issues.push("Thiếu thẻ audio chính #pwa-audio");
      }
      this._lastSelfTest = { ok: issues.length === 0, issues, origin: window.location.origin, build_hash: this.buildInfo.build_hash };
      const existing = document.getElementById("v545-selftest-banner");
      if (issues.length > 0) {
        const ban = existing || document.createElement("div");
        ban.id = "v545-selftest-banner";
        ban.setAttribute("role", "alert");
        ban.textContent = "🚨 LỖI KHỞI ĐỘNG AKI PWA (Self-Test): " + issues.join(" · ");
        if (!existing) document.body.insertBefore(ban, document.body.firstChild);
      } else if (existing) {
        existing.remove();
      }
      return this._lastSelfTest;
    },

    injectBuildAndGuideCard() {
      const cloudView = document.getElementById("pwa-view-cloud");
      if (!cloudView || document.getElementById("v545-diag-card")) return;
      const container = cloudView.querySelector(".container") || cloudView;
      const cidVal = (this.getApp()?.cfg?.clientId || "").trim();
      const gcpMatch = cidVal.startsWith(this.buildInfo.gcp_project_number + "-") ? "✅ Khớp Project 64075694030" : "ℹ Kiểm tra Client ID";
      const card = document.createElement("div");
      card.id = "v545-diag-card";
      card.className = "settings-card";
      card.innerHTML = `
        <h3>🔍 Phiên bản · Origin · Hướng dẫn Chất lượng &amp; Pin (V54.5)</h3>
        <div style="font-size:12.5px;line-height:1.55">
          <div><strong>Build:</strong> <code>${this.buildInfo.app_version}</code> · Hash: <code id="v545-build-hash">${this.buildInfo.build_hash}</code> · Schema: <code>${this.buildInfo.schema_version}</code></div>
          <div><strong>Origin đang mở:</strong> <code id="v545-origin-val">${window.location.origin}</code></div>
          <div><strong>Google OAuth Project:</strong> <code>${this.buildInfo.gcp_project_number}</code> (${gcpMatch}) · Scope: <code>drive.file</code></div>
          <div><strong>Device ID:</strong> <code>${this.deviceId}</code></div>
        </div>
        <hr style="border:none;border-top:1px solid var(--border);margin:10px 0">
        <div style="font-size:12.5px;line-height:1.55">
          <strong>🏆 Chế độ dùng chất lượng cao nhất theo thiết bị:</strong>
          <ul style="margin:6px 0 8px 18px;padding:0">
            <li><strong>PC (<code>127.0.0.1:18530</code>):</strong> Chất lượng ảnh 2.5D/3D, WebGL và Studio render cao nhất, độ trễ 0ms từ SSD NVMe.</li>
            <li><strong>Vivo Pad 3 Pro (<code>workers.dev</code>):</strong> Đọc &amp; Cinema màn hình lớn không cần bật PC. <em>Mẹo pin Android:</em> Vào <strong>Cài đặt → Ứng dụng → Chrome → Pin → Không hạn chế (Unrestricted)</strong> để khóa màn hình nghe 100p+ không bị hệ điều hành tắt nền.</li>
            <li><strong>iPhone (<code>workers.dev</code>):</strong> Bật <strong>🎧 Chỉ tiếng + 📦 Gói bỏ túi 6 chương (~100p)</strong> kèm <strong>🌙 Hẹn tắt</strong> để khóa màn hình không ngắt giữa chương.</li>
          </ul>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-v545-full-asset-sync">📦 Đồng bộ toàn phần (tải lại Bách khoa 4MB &amp; Kho giọng)</button>
        </div>`;
      container.appendChild(card);
      card.querySelector("#btn-v545-full-asset-sync")?.addEventListener("click", () => {
        this.smartDeltaSync({ forceAssets: true, source: "manual_full" });
      });
    },

    // === Track B.2: Anti-Rollback Trackers (>= 5s active play OR explicit user move) ===
    wireAntiRollbackTrackers() {
      const audio = document.getElementById("pwa-audio");
      if (audio) {
        audio.addEventListener("timeupdate", () => {
          if (audio.paused) return;
          const now = Date.now();
          if (this._lastAudioTickMs > 0) {
            const dt = (now - this._lastAudioTickMs) / 1000;
            if (dt > 0 && dt < 3.0) this.activePlaySec += dt;
          }
          this._lastAudioTickMs = now;
          this.updateLocalCursorFromAudio(false);
        });
        audio.addEventListener("pause", () => { this._lastAudioTickMs = 0; });
        audio.addEventListener("seeked", () => {
          this.userMovedCursor = true;
          this.updateLocalCursorFromAudio(true);
        });
      }
      const readBody = document.getElementById("pwa-read-body");
      if (readBody) {
        let scrollT = null;
        window.addEventListener("scroll", () => {
          const readView = document.getElementById("pwa-view-read");
          if (!readView || readView.hidden) return;
          window.clearTimeout(scrollT);
          scrollT = window.setTimeout(() => {
            this.userMovedCursor = true;
            this.updateLocalCursorFromRead();
          }, 350);
        }, { passive: true });
      }
    },

    canPushProgressSafely() {
      // Anti-rollback rule: NEVER push on startup before remote pull + genuine user action (>= 5s play or explicit seek/scroll)
      return this.remotePulledOk && (this.activePlaySec >= 5.0 || this.userMovedCursor);
    },

    getActiveCursor(bookId) {
      const bid = bookId || this.getApp()?.getActiveBookId?.() || "";
      return (bid && this.cursorsByBook[bid]) ? this.cursorsByBook[bid] : null;
    },

    _saveCursor(bid, patch, bumpRev) {
      if (!bid) return null;
      const cur = Object.assign({
        book_id: bid,
        chapter_number: 1,
        sentence_idx: 0,
        audio_sec: 0,
        rev: 0,
        device_id: this.deviceId,
        device_name: (this.getApp()?.cfg?.deviceName) || "Mobile-Browser",
        updated_at: new Date().toISOString(),
        last_mode: "listen",
      }, this.cursorsByBook[bid] || {}, patch || {});
      if (bumpRev) {
        cur.rev = Math.max(Number(cur.rev || 0), Number(this.lastSyncedRev || 0)) + 1;
        cur.device_id = this.deviceId;
        cur.device_name = (this.getApp()?.cfg?.deviceName) || cur.device_name;
        cur.updated_at = new Date().toISOString();
        this.localDirty = true;
      }
      this.cursorsByBook[bid] = cur;
      writeJsonLS(LS_CURSOR_KEY, this.cursorsByBook);

      // Mirror cleanly into app.progressDoc.books[bid] so legacy readers stay 100% aligned!
      const app = this.getApp();
      if (app && app.progressDoc) {
        app.progressDoc.books = app.progressDoc.books || {};
        const bk = app.progressDoc.books[bid] || {};
        bk.chapter_number = cur.chapter_number;
        bk.read_chapter = cur.chapter_number;
        bk.current_sec = cur.audio_sec;
        bk.sentence_idx = cur.sentence_idx;
        bk.story_cursor = cur;
        bk.updated_at = cur.updated_at;
        bk.device_name = cur.device_name;
        bk.device_id = cur.device_id;
        app.progressDoc.books[bid] = bk;
        app.saveProgressLocal?.();
      }
      return cur;
    },

    updateLocalCursorFromAudio(forceBump) {
      const app = this.getApp();
      const audio = document.getElementById("pwa-audio");
      if (!app || !audio) return;
      const bid = app.getActiveBookId?.();
      const chNum = this.getLoadedMediaChapterNum(app);
      if (!bid || !chNum) return;

      let localSec = Number(audio.currentTime || 0);
      let timings = (app.activeUnpacked && app.activeUnpacked.chapter && app.activeUnpacked.chapter.line_timings) || [];
      if (global.AkiV54Player?._activePocketSession) {
        const seg = (global.AkiV54Player._activePocketSession.segments || []).find((s) => Number(s.chapter) === chNum);
        if (seg) localSec = Math.max(0, localSec - Number(seg.start_sec || 0));
        timings = (global.AkiV54Player._activePocketSession.line_timings || []).filter((x) => Number(x.chapter) === chNum);
      }
      let sentIdx = 0;
      for (let i = 0; i < timings.length; i++) {
        const st = Number(timings[i].local_start_sec != null ? timings[i].local_start_sec : (timings[i].start_sec || 0));
        if (localSec >= st - 0.1) sentIdx = i;
        else break;
      }
      const prev = this.cursorsByBook[bid];
      const changedEnough = forceBump || !prev || prev.chapter_number !== chNum || Math.abs(Number(prev.audio_sec || 0) - localSec) >= 5;
      const mode = document.getElementById("pwa-view-cinema")?.hidden === false ? "cinema" : "listen";
      this._saveCursor(bid, { chapter_number: chNum, sentence_idx: sentIdx, audio_sec: Math.round(localSec * 10) / 10, last_mode: mode }, changedEnough && this.canPushProgressSafely());
    },

    updateLocalCursorFromRead() {
      const app = this.getApp();
      if (!app || !app.activeReadChapterNum) return;
      const bid = app.getActiveBookId?.();
      const body = document.getElementById("pwa-read-body");
      if (!bid || !body) return;
      const ps = Array.from(body.querySelectorAll("p"));
      if (!ps.length) return;
      const targetY = Math.min(220, window.innerHeight * 0.3);
      let bestIdx = 0;
      for (let i = 0; i < ps.length; i++) {
        const r = ps[i].getBoundingClientRect();
        if (r.top <= targetY + 40) bestIdx = i;
        else break;
      }
      // Map paragraph -> audio_sec if activeUnpacked matches this chapter!
      let sec = Number(this.cursorsByBook[bid]?.audio_sec || 0);
      const chData = app.activeUnpacked?.chapter;
      if (chData && Number(chData.chapter_number) === Number(app.activeReadChapterNum) && Array.isArray(chData.line_timings) && chData.line_timings.length) {
        const mapped = Math.min(chData.line_timings.length - 1, Math.round((bestIdx / Math.max(1, ps.length - 1)) * (chData.line_timings.length - 1)));
        sec = Number(chData.line_timings[mapped]?.start_sec || 0);
      }
      this._saveCursor(bid, { chapter_number: Number(app.activeReadChapterNum), sentence_idx: bestIdx, audio_sec: Math.round(sec * 10) / 10, last_mode: "read" }, this.canPushProgressSafely());
    },

    recordCursor(reason) {
      const readVisible = document.getElementById("pwa-view-read")?.hidden === false;
      if (readVisible) this.updateLocalCursorFromRead();
      else this.updateLocalCursorFromAudio(true);
    },

    // === Track B.3: One Story Cursor (Read <-> Listen <-> Cinema) — Re-Entrancy & Anti-Flicker Hardened (V54.6) ===
    wireOneStoryCursor() {
      const app = this.getApp();
      if (!app || app._v545CursorWired) return;
      app._v545CursorWired = true;

      // 1. Wrap openAkiChap so opening ANY media chapter IMMEDIATELY locks One Story Cursor & blocks recursive tab sync!
      if (typeof app.openAkiChap === "function" && !app._v546OpenAkiWrapped) {
        app._v546OpenAkiWrapped = true;
        const origOpenAki = app.openAkiChap.bind(app);
        app.openAkiChap = async (book, ch, targetTab) => {
          if (this._openingChapterLock) return;
          this._openingChapterLock = true;
          this._inCursorTabSync = true;
          try {
            const bid = (book && book.book_id) || app.getActiveBookId?.();
            const chN = Number((ch && ch.chapter_number) || 0);
            if (bid && chN > 0) {
              const prev = this.cursorsByBook[bid];
              const keepSec = (prev && Number(prev.chapter_number) === chN) ? Number(prev.audio_sec || 0) : 0;
              const keepSent = (prev && Number(prev.chapter_number) === chN) ? Number(prev.sentence_idx || 0) : 0;
              this._saveCursor(bid, {
                chapter_number: chN,
                sentence_idx: keepSent,
                audio_sec: keepSec,
                last_mode: targetTab === "cinema" ? "cinema" : (targetTab === "read" ? "read" : "listen"),
              }, false);
            }
            const res = await origOpenAki(book, ch, targetTab);
            global.AkiV54Player?.updatePocketButtonLabel?.();
            return res;
          } finally {
            this._openingChapterLock = false;
            window.setTimeout(() => { this._inCursorTabSync = false; }, 120);
          }
        };
      }

      // 2. Wrap openReadChapter so opening ANY read chapter IMMEDIATELY updates One Story Cursor & never recurses!
      if (typeof app.openReadChapter === "function" && !app._v546OpenReadWrapped) {
        app._v546OpenReadWrapped = true;
        const origOpenRead = app.openReadChapter.bind(app);
        app.openReadChapter = async (bookId, chNum, highlightParaIdx, targetScrollPct) => {
          const prevSync = this._inCursorTabSync;
          this._inCursorTabSync = true;
          try {
            const res = await origOpenRead(bookId, chNum, highlightParaIdx, targetScrollPct);
            const bid = bookId || app.getActiveBookId?.();
            const chN = Number(app.activeReadChapterNum || chNum || 0);
            if (bid && chN > 0) {
              const prev = this.cursorsByBook[bid];
              const sameCh = prev && Number(prev.chapter_number) === chN;
              this._saveCursor(bid, {
                chapter_number: chN,
                sentence_idx: Number(highlightParaIdx) >= 0 ? Number(highlightParaIdx) : (sameCh ? Number(prev.sentence_idx || 0) : 0),
                audio_sec: sameCh ? Number(prev.audio_sec || 0) : 0,
                last_mode: "read",
              }, false);
            }
            global.AkiV54Player?.updatePocketButtonLabel?.();
            return res;
          } finally {
            window.setTimeout(() => { this._inCursorTabSync = prevSync; }, 100);
          }
        };
      }

      // 3. Wrap switchTab cleanly with strict re-entrancy guard (ZERO ping-pong / ZERO flicker!)
      const origSwitchTab = app.switchTab.bind(app);
      app.switchTab = (tab) => {
        if (this._inCursorTabSync || this._openingChapterLock) {
          origSwitchTab(tab);
          return;
        }
        // Snapshot leaving tab cursor BEFORE switching!
        if (document.getElementById("pwa-view-read")?.hidden === false) {
          this.updateLocalCursorFromRead();
        } else if (document.getElementById("pwa-view-listen")?.hidden === false || document.getElementById("pwa-view-cinema")?.hidden === false) {
          this.updateLocalCursorFromAudio(false);
        }

        origSwitchTab(tab);
        global.AkiV54Player?.updatePocketButtonLabel?.();

        if (tab !== "read" && tab !== "listen" && tab !== "cinema") return;
        const bid = app.getActiveBookId?.();
        const cur = this.getActiveCursor(bid);
        if (!cur || !cur.chapter_number) return;

        if (tab === "read") {
          this.syncReadViewToCursor(cur).catch(() => {});
        } else if (tab === "listen" || tab === "cinema") {
          this.syncMediaViewToCursor(cur, tab).catch(() => {});
        }
      };
    },

    async syncReadViewToCursor(cur) {
      const app = this.getApp();
      if (!app || !cur || !cur.chapter_number || this._inCursorTabSync || this._openingChapterLock) return;
      this._inCursorTabSync = true;
      try {
        const bid = cur.book_id || app.getActiveBookId?.();
        if (Number(app.activeReadChapterNum || 0) !== Number(cur.chapter_number)) {
          await app.openReadChapter(bid, Number(cur.chapter_number));
        }
        window.setTimeout(() => {
          const body = document.getElementById("pwa-read-body");
          if (!body) return;
          const ps = Array.from(body.querySelectorAll("p"));
          if (!ps.length) return;
          let pIdx = Number(cur.sentence_idx || 0);
          const chData = app.activeUnpacked?.chapter;
          if (chData && Number(chData.chapter_number) === Number(cur.chapter_number) && Array.isArray(chData.line_timings) && chData.line_timings.length && ps.length !== chData.line_timings.length) {
            pIdx = Math.round((pIdx / Math.max(1, chData.line_timings.length - 1)) * (ps.length - 1));
          }
          pIdx = Math.max(0, Math.min(ps.length - 1, pIdx));
          const target = ps[pIdx];
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.classList.add("v545-para-flash");
            window.setTimeout(() => target.classList.remove("v545-para-flash"), 2000);
          }
        }, 120);
      } finally {
        window.setTimeout(() => { this._inCursorTabSync = false; }, 160);
      }
    },

    async syncMediaViewToCursor(cur, tab) {
      const app = this.getApp();
      if (!app || !cur || !cur.chapter_number || this._inCursorTabSync || this._openingChapterLock) return;
      const audio = document.getElementById("pwa-audio");
      const activeChNum = this.getLoadedMediaChapterNum(app);

      // Already on the exact right chapter! Just sync time/line/panel — ZERO reload!
      if (activeChNum === Number(cur.chapter_number) && audio && audio.src) {
        let targetSec = Number(cur.audio_sec || 0);
        const chData = app.activeUnpacked?.chapter;
        if (cur.last_mode === "read" && chData && Array.isArray(chData.line_timings) && chData.line_timings.length) {
          const readPs = document.querySelectorAll("#pwa-read-body p").length || chData.line_timings.length;
          const lIdx = Math.max(0, Math.min(chData.line_timings.length - 1, Math.round((Number(cur.sentence_idx || 0) / Math.max(1, readPs - 1)) * (chData.line_timings.length - 1))));
          targetSec = Number(chData.line_timings[lIdx]?.start_sec || targetSec);
        }
        if (Math.abs((audio.currentTime || 0) - targetSec) >= 2.0 && Number.isFinite(targetSec)) {
          audio.currentTime = targetSec;
          app.syncLineHighlight?.(targetSec, true);
          global.AkiV54Player?.updateCinemaThreeLine?.(targetSec, true);
        }
        return;
      }

      // Pocket session already contains this chapter -> seek seamlessly inside it!
      if (global.AkiV54Player?._activePocketSession && Array.isArray(global.AkiV54Player._activePocketSession.chapters) && global.AkiV54Player._activePocketSession.chapters.includes(Number(cur.chapter_number))) {
        global.AkiV54Player.seekToChapter(Number(cur.chapter_number), Number(cur.audio_sec || 0));
        return;
      }

      // Different chapter -> open matching .akichap ONCE under strict lock!
      const book = (app.libraryIndex?.books || []).find((b) => b.book_id === (cur.book_id || app.getActiveBookId?.()));
      const chObj = book && (book.chapters || []).find((c) => Number(c.chapter_number) === Number(cur.chapter_number));
      if (book && chObj && !this._openingChapterLock) {
        await app.openAkiChap(book, chObj, tab);
        const a2 = document.getElementById("pwa-audio");
        if (a2 && Number(cur.audio_sec || 0) > 1) {
          a2.currentTime = Number(cur.audio_sec);
          app.syncLineHighlight?.(a2.currentTime, true);
          global.AkiV54Player?.updateCinemaThreeLine?.(a2.currentTime, true);
        }
      }
    },

    // === Track B.2: 3-Tier Smart Delta Sync (< 1.5s Fast Resume) ===
    wireSmartSyncOverride() {
      const app = this.getApp();
      if (!app || app._v545SyncWrapped) return;
      app._v545SyncWrapped = true;

      app.oneClickFullSync = async (onStage) => {
        return await this.smartDeltaSync({ forceAssets: false, source: "one_click_btn", onStage });
      };

      const origSyncProgress = app.syncProgress?.bind(app);
      app.syncProgress = async (reason) => {
        // Block startup auto-push before remote pull + >= 5s active play!
        if (!this.canPushProgressSafely() && reason !== "one_click_sync" && reason !== "broker_auto" && reason !== "login" && reason !== "force_push") {
          return;
        }
        if (!app.hasValidDriveToken?.()) {
          // Queue locally if token expired (401) so zero progress is ever lost!
          writeJsonLS(LS_PENDING_KEY, { cursors: this.cursorsByBook, saved_at: new Date().toISOString() });
          return;
        }
        if (origSyncProgress) {
          try {
            await origSyncProgress(reason);
          } catch (e) {
            writeJsonLS(LS_PENDING_KEY, { cursors: this.cursorsByBook, saved_at: new Date().toISOString() });
          }
        }
      };
    },

    async onAuthReady() {
      await this.fastResumeSync("broker_boot");
      // Flush any offline pending push safely after remote pull!
      const pending = readJsonLS(LS_PENDING_KEY, null);
      if (pending && this.remotePulledOk && this.canPushProgressSafely()) {
        localStorage.removeItem(LS_PENDING_KEY);
        await this.getApp()?.syncProgress?.("force_push").catch(() => {});
      }
    },

    async fastResumeSync(source) {
      const app = this.getApp();
      if (!app || !app.hasValidDriveToken?.() || this._syncingNow) return { ok: false };
      this._syncingNow = true;
      const t0 = performance.now();
      try {
        // 1. Pull lightweight progress_v3.json (< 5 KB!) first
        const pf = await app.findDriveFileByName?.(PROGRESS_FILE_NAME).catch(() => null);
        let remoteDoc = null;
        if (pf && pf.id) {
          const r = await app.driveFetch(`/drive/v3/files/${encodeURIComponent(pf.id)}?alt=media`);
          if (r.status === 401) {
            writeJsonLS(LS_PENDING_KEY, { cursors: this.cursorsByBook, saved_at: new Date().toISOString() });
            return { ok: false, authExpired: true };
          }
          if (r.ok) remoteDoc = await r.json();
        }
        this.remotePulledOk = true;

        // 2. Check library_index.json headRevisionId (Metadata Delta — skip full download if unchanged!)
        const libMeta = await app.findDriveFileByName?.("library_index.json").catch(() => null);
        if (libMeta && libMeta.id && (libMeta.headRevisionId !== this.cachedRevs.library_index || !app.libraryIndex)) {
          await app.loadLibraryIndex().catch(() => {});
          this.cachedRevs.library_index = libMeta.headRevisionId || "loaded";
          writeJsonLS(LS_REV_KEY, this.cachedRevs);
        }

        // 3. Reconcile remote story_cursor with Anti-Rollback & Offline Conflict Detection!
        if (remoteDoc && remoteDoc.books) {
          this._reconcileRemoteCursors(remoteDoc);
        }

        const ms = Math.round(performance.now() - t0);
        const msg = `✓ Đồng bộ nhanh hoàn tất (${ms}ms · rev=${this.lastSyncedRev})`;
        const stEl = document.getElementById("pwa-cloud-status");
        if (stEl) stEl.textContent = msg;
        const syncEl = document.getElementById("pwa-sync-status");
        if (syncEl) syncEl.textContent = msg;
        return { ok: true, elapsed_ms: ms };
      } finally {
        this._syncingNow = false;
      }
    },

    async smartDeltaSync(opts) {
      const o = opts || {};
      const report = (m) => { if (typeof o.onStage === "function") try { o.onStage(m); } catch (_) {} };
      const app = this.getApp();
      if (!app) return { ok: false };

      if (!app.hasValidDriveToken?.()) {
        report("🔐 Xác thực Drive…");
        const okAuth = await app.connectGoogleDrive({ skipPostActions: true });
        if (!okAuth && !app.accessToken) return { ok: false, loggedIn: false };
      }

      const t0 = performance.now();
      report("⚡ Đồng bộ tiến độ…");
      await this.fastResumeSync(o.source || "smart_sync");

      // Push local cursor ONLY if safe (remotePulledOk && (activePlaySec >= 5 || userMovedCursor))
      if (this.canPushProgressSafely()) {
        report("☁️ Đẩy tiến độ mới…");
        await app.syncProgress("one_click_sync").catch(() => {});
        this.localDirty = false;
      }

      // Tier 3 Asset Sync: download 4MB codex_bundle.json ONLY when Drive headRevisionId changed or forced!
      let codexUpdated = false;
      try {
        const cxMeta = await app.findDriveFileByName?.("codex_bundle.json").catch(() => null);
        const remoteCxRev = (cxMeta && cxMeta.headRevisionId) || "";
        if (o.forceAssets || (remoteCxRev && remoteCxRev !== this.cachedRevs.codex_bundle)) {
          report("🎭 Cập nhật Bách khoa mới…");
          await app.loadPwaCodex?.(false, true).catch(() => {});
          this.cachedRevs.codex_bundle = remoteCxRev || "loaded";
          writeJsonLS(LS_REV_KEY, this.cachedRevs);
          codexUpdated = true;
        }
      } catch (_) {}

      if (o.forceAssets) {
        report("🎙 Cập nhật Kho giọng…");
        await app.loadVoiceAuditionArena?.(true).catch(() => {});
      }

      const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
      app.toast(`✅ Đồng bộ xong trong ${elapsed}s${codexUpdated ? " (đã cập nhật Bách khoa mới)" : " (Bách khoa đã mới nhất)"}!`);
      return { ok: true, elapsed_sec: Number(elapsed), codexUpdated };
    },

    _reconcileRemoteCursors(remoteDoc) {
      const app = this.getApp();
      const bid = app?.getActiveBookId?.() || Object.keys(remoteDoc.books || {})[0];
      if (!bid || !remoteDoc.books || !remoteDoc.books[bid]) return;
      const rBk = remoteDoc.books[bid];
      const rCur = rBk.story_cursor || {
        book_id: bid,
        chapter_number: Number(rBk.chapter_number || rBk.read_chapter || 0),
        sentence_idx: Number(rBk.sentence_idx || 0),
        audio_sec: Number(rBk.current_sec || 0),
        rev: Number(rBk.rev || 1),
        device_id: rBk.device_id || "remote",
        device_name: rBk.device_name || "Thiết bị khác",
        updated_at: rBk.updated_at || new Date().toISOString(),
        last_mode: rBk.last_mode || "listen",
      };
      if (!rCur.chapter_number) return;

      const lCur = this.cursorsByBook[bid];
      const remoteRev = Number(rCur.rev || 0);
      const localRev = Number(lCur?.rev || 0);
      const isDifferentDevice = rCur.device_id && rCur.device_id !== this.deviceId;
      const remoteAhead = (remoteRev > localRev) || (!lCur) || (new Date(rCur.updated_at || 0).getTime() > new Date(lCur.updated_at || 0).getTime() + 5000);

      // Offline 2-way conflict detection: BOTH local dirty AND remote moved to a different chapter!
      if (this.localDirty && lCur && isDifferentDevice && remoteRev > this.lastSyncedRev && Number(lCur.chapter_number) !== Number(rCur.chapter_number)) {
        this.showConflictModal(lCur, rCur);
        return;
      }

      this.lastSyncedRev = Math.max(this.lastSyncedRev, remoteRev);
      if (remoteAhead) {
        this._saveCursor(bid, rCur, false);
        if (isDifferentDevice) {
          this.showAutoResumeCard(rCur);
        }
      }
    },

    showConflictModal(localCur, remoteCur) {
      if (document.getElementById("v545-conflict-modal")) return;
      const wrap = document.createElement("div");
      wrap.id = "v545-conflict-modal";
      wrap.innerHTML = `
        <div id="v545-conflict-box" role="dialog" aria-modal="true">
          <h3 style="margin:0 0 8px;color:#fbbf24">⚡ Phát hiện 2 mốc đọc/nghe khác nhau khi ngoại tuyến</h3>
          <p style="font-size:13px;line-height:1.5;margin:0 0 12px">Cả thiết bị này và <strong>${remoteCur.device_name}</strong> đều có thay đổi mới. Chọn mốc bạn muốn giữ (không tự ghi đè):</p>
          <div style="display:flex;flex-direction:column;gap:8px">
            <button type="button" class="btn btn-primary" id="btn-v545-pick-remote">☁ Dùng mốc ${remoteCur.device_name}: Ch.${remoteCur.chapter_number} · ${fmtMMSS(remoteCur.audio_sec)}</button>
            <button type="button" class="btn btn-secondary" id="btn-v545-pick-local">📱 Giữ mốc máy này: Ch.${localCur.chapter_number} · ${fmtMMSS(localCur.audio_sec)}</button>
          </div>
        </div>`;
      document.body.appendChild(wrap);
      wrap.querySelector("#btn-v545-pick-remote")?.addEventListener("click", () => {
        wrap.remove();
        this.localDirty = false;
        this._saveCursor(remoteCur.book_id, remoteCur, false);
        this.showAutoResumeCard(remoteCur);
      });
      wrap.querySelector("#btn-v545-pick-local")?.addEventListener("click", () => {
        wrap.remove();
        this._saveCursor(localCur.book_id, localCur, true);
        this.getApp()?.syncProgress?.("force_push").catch(() => {});
      });
    },

    // === Track B.2: Safe iOS Auto-Resume Floating Card (Download+Checksum OPFS BEFORE Play -> zero NotAllowedError!) ===
    showAutoResumeCard(cur) {
      let card = document.getElementById("v545-auto-resume-card");
      if (!card) {
        card = document.createElement("div");
        card.id = "v545-auto-resume-card";
        const main = document.querySelector("main, .pwa-shell") || document.body;
        main.insertBefore(card, main.firstChild);
      }
      card.hidden = false;
      card.innerHTML = `
        <div style="font-size:13px">
          <strong>▶ Tiếp tục Ch.${cur.chapter_number} · ${fmtMMSS(cur.audio_sec)}</strong>
          <span class="muted"> (từ ${cur.device_name || "thiết bị khác"})</span>
        </div>
        <div style="display:flex;gap:6px">
          <button type="button" class="btn btn-primary btn-sm" id="btn-v545-resume-go">▶ Mở ngay</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-v545-resume-dismiss">✕</button>
        </div>`;
      const btnGo = card.querySelector("#btn-v545-resume-go");
      card.querySelector("#btn-v545-resume-dismiss")?.addEventListener("click", () => { card.hidden = true; });
      btnGo?.addEventListener("click", async () => {
        const app = this.getApp();
        if (!app) return;
        btnGo.disabled = true;
        btnGo.textContent = "⏳ Đang chuẩn bị…";
        try {
          const book = (app.libraryIndex?.books || []).find((b) => b.book_id === cur.book_id) || app.libraryIndex?.books?.[0];
          const chObj = book && (book.chapters || []).find((c) => Number(c.chapter_number) === Number(cur.chapter_number));
          if (book && chObj) {
            await app.openAkiChap(book, chObj, cur.last_mode === "cinema" ? "cinema" : "listen");
            const audio = document.getElementById("pwa-audio");
            if (audio && Number(cur.audio_sec || 0) > 1) {
              audio.currentTime = Number(cur.audio_sec);
              app.syncLineHighlight?.(audio.currentTime, true);
              global.AkiV54Player?.updateCinemaThreeLine?.(audio.currentTime, true);
            }
            if (cur.last_mode === "read") {
              app.switchTab("read");
            }
            // Safe iOS gesture fallback: attempt play; if NotAllowedError after async fetch, prompt 1 clean tap!
            if (audio && cur.last_mode !== "read") {
              try {
                await audio.play();
                card.hidden = true;
              } catch (_) {
                btnGo.disabled = false;
                btnGo.textContent = `▶ Bấm phát Ch.${cur.chapter_number} · ${fmtMMSS(cur.audio_sec)}`;
                btnGo.onclick = () => { audio.play().catch(() => {}); card.hidden = true; };
              }
            } else {
              card.hidden = true;
            }
          } else {
            await app.openReadChapter(cur.book_id, Number(cur.chapter_number));
            app.switchTab("read");
            card.hidden = true;
          }
        } catch (err) {
          btnGo.disabled = false;
          btnGo.textContent = "▶ Thử lại";
          app.toast("Lỗi mở chương tiếp tục: " + (err && err.message || err));
        }
      });
    },

    // === Track B.3: Smart TOC Badges & Auto-Scroll to Active Chapter ===
    wireSmartTocObserver() {
      const tocList = document.getElementById("pwa-drawer-toc-list");
      const drawer = document.getElementById("pwa-read-drawer");
      if (!tocList || !drawer) return;
      const decorate = () => {
        const app = this.getApp();
        const bid = app?.getActiveBookId?.();
        const cur = this.getActiveCursor(bid);
        const curCh = Number(cur?.chapter_number || app?.activeReadChapterNum || this.getLoadedMediaChapterNum(app) || 0);
        const book = (app?.libraryIndex?.books || []).find((b) => b.book_id === bid);
        const mediaSet = new Set((book?.chapters || []).map((c) => Number(c.chapter_number)));
        let activeRow = null;
        tocList.querySelectorAll("[data-ch], button").forEach((el) => {
          const m = (el.getAttribute("data-ch") || el.textContent || "").match(/\b(\d{1,5})\b/);
          if (!m) return;
          const chN = Number(m[1]);
          if (el.querySelector(".v545-toc-pills")) return;
          const wrap = document.createElement("span");
          wrap.className = "v545-toc-pills";
          if (chN === curCh) {
            wrap.innerHTML += '<span class="v545-pill active">◐ Đang nghe/đọc</span>';
            activeRow = el;
          } else if (curCh > 0 && chN < curCh) {
            wrap.innerHTML += '<span class="v545-pill done">✓ Đã qua</span>';
          }
          if (mediaSet.has(chN)) {
            wrap.innerHTML += '<span class="v545-pill off">☁ Audio</span>';
          }
          if (wrap.childElementCount) el.appendChild(wrap);
        });
        if (activeRow) activeRow.scrollIntoView({ block: "center", behavior: "instant" });
      };
      const mo = new MutationObserver(() => decorate());
      mo.observe(tocList, { childList: true });
      const moD = new MutationObserver(() => { if (!drawer.hidden) window.setTimeout(decorate, 60); });
      moD.observe(drawer, { attributes: true, attributeFilter: ["hidden"] });
    },
  };

  global.AkiV545 = AkiV545;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => AkiV545.init());
  } else {
    AkiV545.init();
  }
})(window);
