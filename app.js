/* AKI Reader Cloud V42.0 LIVE-SYNC & CANON CODEX PWA — Live Listen Panel Sync + Canon Portraits + Vietnamese WOFF2 + fflate/OPFS + Sync V2 CRDT */
(function () {
  "use strict";

  const AKICHAP_CACHE = "aki-akichap-offline-v1";
  const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
  const THEMES = ["dark", "sepia", "light"];
  const PWA_FONTS = {
    literata: '"Literata", "Noto Serif", serif',
    lora: '"Lora", "Noto Serif", serif',
    "noto-serif": '"Noto Serif", "Literata", serif',
    "be-vietnam-pro": '"Be Vietnam Pro", system-ui, sans-serif'
  };

  function nfc(s) { return typeof s === "string" ? s.normalize("NFC") : String(s || ""); }

  function resolveActivePanelIndex(currentSec, durationSec, panels, lineTimings) {
    const arr = Array.isArray(panels) ? panels : [];
    if (!arr.length) return -1;
    const cur = Math.max(0, Number(currentSec) || 0);
    let hasPanelTimes = false;
    let lastStarted = -1;
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i] || {};
      let pStart = Number.isFinite(Number(p.start_sec)) && p.start_sec !== undefined ? Number(p.start_sec) : Infinity;
      let pEnd = Number.isFinite(Number(p.end_sec)) && p.end_sec !== undefined ? Number(p.end_sec) : -Infinity;
      if (Array.isArray(p.lines) && p.lines.length) {
        for (let j = 0; j < p.lines.length; j++) {
          const st = Number(p.lines[j].start_sec);
          const en = Number(p.lines[j].end_sec);
          if (Number.isFinite(st) && st < pStart) pStart = st;
          if (Number.isFinite(en) && en > pEnd) pEnd = en;
        }
      }
      if (pStart < Infinity) {
        hasPanelTimes = true;
        if (pEnd < pStart) pEnd = pStart + 2;
        if (cur >= pStart && cur <= pEnd + 0.45) return i;
        if (cur >= pStart) lastStarted = i;
      }
    }
    if (hasPanelTimes) return lastStarted >= 0 ? lastStarted : 0;

    const lts = Array.isArray(lineTimings) ? lineTimings : [];
    let lastLtPanel = -1;
    for (let i = 0; i < lts.length; i++) {
      const lt = lts[i] || {};
      const st = Number(lt.start_sec || 0);
      const en = Number(lt.end_sec || st + 2);
      const pNum = Number(lt.panel_index || 0);
      if (pNum >= 1 && pNum <= arr.length) {
        if (cur >= st && cur <= en + 0.45) return pNum - 1;
        if (cur >= st) lastLtPanel = pNum - 1;
      }
    }
    if (lastLtPanel >= 0) return lastLtPanel;

    const dur = Math.max(0, Number(durationSec) || 0);
    if (dur > 0) {
      const frac = Math.max(0, Math.min(0.9999, cur / dur));
      return Math.min(arr.length - 1, Math.floor(frac * arr.length));
    }
    return 0;
  }

  function mergeMicroSplitLines(rawTimings) {
    const src = Array.isArray(rawTimings) ? rawTimings : [];
    const out = [];
    for (let i = 0; i < src.length; i++) {
      const lt = src[i] || {};
      const text = nfc(lt.text || "").trim();
      const speaker = nfc(lt.speaker || "").trim();
      const start = Number(lt.start_sec || 0);
      const end = Number(lt.end_sec || start + 1.5);
      const prev = out.length ? out[out.length - 1] : null;
      const sameSpk = prev && prev.speaker === speaker;
      const gap = prev ? (start - prev.end_sec) : 99;
      const isMicro = text.length > 0 && text.length < 16;
      const prevWasMicro = prev && prev.text.length < 16;
      if (prev && sameSpk && gap >= -0.2 && gap < 1.2 && (isMicro || prevWasMicro) && (prev.text.length + text.length + 1) <= 130) {
        prev.text = (prev.text + " " + text).replace(/\s+/g, " ").trim();
        prev.end_sec = Math.max(prev.end_sec, end);
        prev.orig_indices.push(i);
      } else {
        out.push({
          speaker,
          voice_name: nfc(lt.voice_name || (speaker ? "VieNeu" : "Piper Ngọc Ngạn")),
          text,
          start_sec: start,
          end_sec: end,
          panel_index: Number(lt.panel_index || 0),
          orig_indices: [i]
        });
      }
    }
    return out;
  }

  function monogramUri(name, gender) {
    const parts = nfc(name).split(/\s+/).filter(Boolean);
    const ini = parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : (parts[0] || "AK").slice(0, 2).toUpperCase();
    const bg = gender === "nu" ? "#5b2a47" : "#1f3556";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="14" fill="${bg}"/><text x="48" y="58" text-anchor="middle" font-family="Be Vietnam Pro, sans-serif" font-size="32" font-weight="700" fill="#e5b869">${ini}</text></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }

  function detectDefaultDevice() {
    const ua = navigator.userAgent || "";
    const plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    const touch = Number(navigator.maxTouchPoints || 0);
    const minSide = Math.min(window.screen ? window.screen.width : window.innerWidth, window.screen ? window.screen.height : window.innerHeight);
    if (/iPhone|iPod/i.test(ua)) return "iPhone-Chrome";
    if (/iPad/i.test(ua) || (/Mac/i.test(plat) && touch > 1)) return "iPad-Browser";
    if (/Android/i.test(ua) || /Android/i.test(plat)) {
      if (/Mobile/i.test(ua) && minSide < 600) return "Android-Phone";
      return "Android-Tablet";
    }
    // Chrome on Android Tablet with "Request Desktop Site" enabled reports Linux/X11 + touch > 1!
    if (/Linux/i.test(ua) && touch > 1) {
      return minSide >= 600 ? "Android-Tablet" : "Android-Phone";
    }
    if (touch > 1 && minSide >= 600 && !/Windows/i.test(ua)) return "Android-Tablet";
    return "PC-Browser";
  }

  function mergeLwwLists(localItems, remoteItems) {
    const byId = new Map();
    [localItems || [], remoteItems || []].forEach((arr) => {
      arr.forEach((it) => {
        if (!it || !it.id) return;
        const prev = byId.get(it.id);
        const curTs = Date.parse(it.updated_at || it.created_at || "") || 0;
        const prevTs = prev ? (Date.parse(prev.updated_at || prev.created_at || "") || 0) : -1;
        if (!prev || curTs >= prevTs) byId.set(it.id, Object.assign({}, it));
      });
    });
    return Array.from(byId.values())
      .filter((x) => !x.deleted)
      .sort((a, b) => (Date.parse(b.updated_at || b.created_at || "") || 0) - (Date.parse(a.updated_at || a.created_at || "") || 0))
      .slice(0, 100);
  }

  function mergeProgressDocs(localDoc, remoteDoc) {
    const lb = (localDoc && localDoc.books) || {};
    const rb = (remoteDoc && remoteDoc.books) || {};
    const ids = Array.from(new Set([...Object.keys(lb), ...Object.keys(rb)])).sort();
    const outBooks = {};
    let lastBook = "";
    let lastTs = -1;
    ids.forEach((bid) => {
      const l = lb[bid];
      const r = rb[bid];
      if (!l) { outBooks[bid] = Object.assign({}, r); }
      else if (!r) { outBooks[bid] = Object.assign({}, l); }
      else {
        const lTs = Date.parse(l.updated_at || "") || 0;
        const rTs = Date.parse(r.updated_at || "") || 0;
        const newer = lTs >= rTs ? Object.assign({}, l) : Object.assign({}, r);
        const older = lTs >= rTs ? r : l;
        if (Number(l.chapter_number) === Number(r.chapter_number) && !newer.explicit_seek_back) {
          newer.current_sec = Math.max(Number(l.current_sec || 0), Number(r.current_sec || 0));
        }
        const bms = mergeLwwLists(l.bookmarks, r.bookmarks);
        if (bms.length) newer.bookmarks = bms;
        const anns = mergeLwwLists(l.annotations, r.annotations);
        if (anns.length) newer.annotations = anns;
        const fids = mergeLwwLists(l.fidelity_ratings, r.fidelity_ratings);
        if (fids.length) newer.fidelity_ratings = fids;
        if (older.device_name && older.device_name !== newer.device_name) {
          newer.previous_device_checkpoint = {
            device_name: older.device_name,
            chapter_number: Number(older.chapter_number || 0),
            current_sec: Number(older.current_sec || 0),
            updated_at: older.updated_at || ""
          };
        }
        outBooks[bid] = newer;
      }
      const ts = Date.parse(outBooks[bid].updated_at || "") || 0;
      if (ts >= lastTs) { lastTs = ts; lastBook = bid; }
    });
    const lp = (localDoc && localDoc.preferences) || {};
    const rp = (remoteDoc && remoteDoc.preferences) || {};
    const prefs = (Date.parse(rp.updated_at || "") || 0) > (Date.parse(lp.updated_at || "") || 0) ? Object.assign({}, rp) : Object.assign({}, lp);
    return {
      schema: "aki.drive.progress.v2",
      updated_at: new Date().toISOString(),
      last_book_id: lastBook,
      preferences: prefs,
      books: outBooks
    };
  }

  const AkiPWA = {
    cfg: {
      deviceName: detectDefaultDevice(),
      clientId: "",
      apiBase: "https://www.googleapis.com",
      relayUrl: "",
      relaySecret: ""
    },
    accessToken: "",
    libraryIndex: null,
    activeChapterMeta: null,
    activeUnpacked: null,
    activePanelIdx: 0,
    activeListenPanelIdx: -1,
    listenArtSync: true,
    displayTimings: [],
    activeLineIdx: -1,
    activeDisplayLineIdx: -1,
    manualScrollUntil: 0,
    fontSize: 19,
    resolveActivePanelIndex,
    fontSerif: true,
    autoNext: true,
    sleepUntilChapterEnd: false,
    sleepTimer: null,
    progressDoc: { schema: "aki.drive.progress.v1", books: {} },
    toastTimer: null,

    async start() {
      this.loadConfig();
      await this.loadPublicPwaConfig();
      this.applyTheme(localStorage.getItem("aki_pwa_theme") || "dark");
      this.registerSW();
      this.bindUI();
      this.loadLocalProgress();

      // URL query override for local Mock Drive E2E (?driveApiBase=http://127.0.0.1:PORT&token=mock&device=iPhone-Chrome)
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("driveApiBase")) {
        this.cfg.apiBase = sp.get("driveApiBase").replace(/\/+$/, "");
        document.getElementById("cfg-api-base").value = this.cfg.apiBase;
      }
      if (sp.get("token")) this.accessToken = sp.get("token");
      if (sp.get("device")) {
        this.cfg.deviceName = sp.get("device");
        document.getElementById("cfg-device-name").value = this.cfg.deviceName;
      }

      await this.requestPersistentStorage();
      await this.refreshOfflineList();
      await this.loadLibraryIndex();
      await this.syncProgress("startup");
    },

    async requestPersistentStorage() {
      try {
        if (navigator.storage && navigator.storage.persist) {
          this._persistGranted = await navigator.storage.persist();
        }
      } catch (_) {}
    },

    async loadPublicPwaConfig() {
      try {
        const resp = await fetch("./pwa_config.json", { cache: "no-cache" });
        if (!resp.ok) return;
        const pub = await resp.json();
        this.publicConfig = pub;
        if (!this.cfg.clientId && pub.web_client_id) {
          this.cfg.clientId = String(pub.web_client_id).trim();
          const el = document.getElementById("cfg-client-id");
          if (el) el.value = this.cfg.clientId;
        }
        if (!this.cfg.relayUrl && pub.relay_url) {
          this.cfg.relayUrl = String(pub.relay_url).trim();
          const elR = document.getElementById("cfg-relay-url");
          if (elR) elR.value = this.cfg.relayUrl;
        }
        if (pub.app_name) {
          document.title = `${pub.app_name} Cloud · V42.0 LIVE-SYNC & CANON CODEX`;
        }
        const sub = document.getElementById("pwa-hero-sub");
        if (sub && this.cfg.clientId) {
          sub.textContent = `Đã cấu hình sẵn Google Drive (${this.cfg.deviceName}) · 1 chương = 1 tệp .akichap (WebP + AAC audio.m4a 64 kbps).`;
        }
      } catch (_) {}
    },

    registerSW() {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      }
    },

    loadConfig() {
      const detected = detectDefaultDevice();
      try {
        const saved = JSON.parse(localStorage.getItem("aki_pwa_cfg") || "{}");
        Object.assign(this.cfg, saved);
        // Auto-correct stale default "PC-Browser" on real Tablet/iPhone when user never typed a custom name
        if (!saved.deviceNameCustom && (this.cfg.deviceName === "PC-Browser" || !this.cfg.deviceName) && detected !== "PC-Browser") {
          this.cfg.deviceName = detected;
        }
      } catch (_) {}
      document.getElementById("cfg-device-name").value = this.cfg.deviceName || detected;
      document.getElementById("cfg-client-id").value = this.cfg.clientId || "";
      document.getElementById("cfg-api-base").value = this.cfg.apiBase || "https://www.googleapis.com";
      document.getElementById("cfg-relay-url").value = this.cfg.relayUrl || "";
      document.getElementById("cfg-relay-secret").value = this.cfg.relaySecret || "";
    },

    saveConfig() {
      const typed = (document.getElementById("cfg-device-name").value || "").trim();
      const detected = detectDefaultDevice();
      this.cfg.deviceName = typed || detected;
      this.cfg.deviceNameCustom = Boolean(typed && typed !== detected);
      this.cfg.clientId = (document.getElementById("cfg-client-id").value || "").trim();
      this.cfg.apiBase = (document.getElementById("cfg-api-base").value || "https://www.googleapis.com").trim().replace(/\/+$/, "");
      this.cfg.relayUrl = (document.getElementById("cfg-relay-url").value || "").trim();
      this.cfg.relaySecret = (document.getElementById("cfg-relay-secret").value || "").trim();
      localStorage.setItem("aki_pwa_cfg", JSON.stringify(this.cfg));
      this.toast("Đã lưu cấu hình thiết bị & Drive.");
    },

    loadLocalProgress() {
      try {
        const p = JSON.parse(localStorage.getItem("aki_pwa_progress") || "{}");
        if (p && p.books) this.progressDoc = p;
      } catch (_) {}
    },

    saveLocalProgress() {
      localStorage.setItem("aki_pwa_progress", JSON.stringify(this.progressDoc));
    },

    applyTheme(th) {
      const t = THEMES.includes(th) ? th : "dark";
      document.documentElement.setAttribute("data-theme", t);
      localStorage.setItem("aki_pwa_theme", t);
    },

    toast(msg) {
      const el = document.getElementById("pwa-toast");
      if (!el) return;
      el.textContent = msg;
      el.hidden = false;
      window.clearTimeout(this.toastTimer);
      this.toastTimer = window.setTimeout(() => { el.hidden = true; }, 3000);
    },

    switchTab(tab) {
      document.querySelectorAll(".pwa-view").forEach((v) => {
        const on = v.getAttribute("data-view") === tab;
        v.hidden = !on;
        v.classList.toggle("is-active", on);
      });
      document.querySelectorAll("[data-tab]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-tab") === tab);
      });
      if (tab === "cloud") this.refreshOfflineList();
      if (tab === "codex") this.loadPwaCodex();
    },

    bindUI() {
      document.querySelectorAll("[data-tab]").forEach((b) => {
        b.addEventListener("click", () => this.switchTab(b.getAttribute("data-tab")));
      });
      document.getElementById("btn-pwa-theme").addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-theme") || "dark";
        this.applyTheme(THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length]);
      });
      document.getElementById("btn-pwa-font-dec").addEventListener("click", () => {
        this.fontSize = Math.max(15, this.fontSize - 1);
        document.documentElement.style.setProperty("--font-size", this.fontSize + "px");
      });
      document.getElementById("btn-pwa-font-inc").addEventListener("click", () => {
        this.fontSize = Math.min(28, this.fontSize + 1);
        document.documentElement.style.setProperty("--font-size", this.fontSize + "px");
      });
      const savedFont = localStorage.getItem("aki_pwa_font") || "literata";
      const savedAlign = localStorage.getItem("aki_pwa_align") || "left";
      const applyFont = (fk) => {
        this.fontKey = fk;
        document.documentElement.style.setProperty("--read-family", PWA_FONTS[fk] || PWA_FONTS.literata);
        const fs = document.getElementById("pwa-font-select");
        if (fs) fs.value = fk;
        localStorage.setItem("aki_pwa_font", fk);
      };
      const applyAlign = (al) => {
        this.readAlign = al;
        document.documentElement.style.setProperty("--read-align", al);
        const ab = document.getElementById("btn-pwa-align");
        if (ab) ab.textContent = al === "justify" ? "≡ Đều" : "≡ Trái";
        localStorage.setItem("aki_pwa_align", al);
      };
      applyFont(savedFont);
      applyAlign(savedAlign);

      document.getElementById("pwa-font-select")?.addEventListener("change", (ev) => {
        applyFont(ev.target.value);
        this.recordPreferences();
      });
      document.getElementById("btn-pwa-align")?.addEventListener("click", () => {
        applyAlign(this.readAlign === "justify" ? "left" : "justify");
        this.recordPreferences();
      });

      // V41.0: 1-Tap Visual-Story Fidelity Rating inside PWA Cinema (Sync V2 CRDT)
      document.querySelectorAll("[data-pwa-fidelity]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!this.activeChapterMeta) { this.toast("Hãy mở một chương trước khi đánh giá."); return; }
          const verdict = btn.getAttribute("data-pwa-fidelity");
          const bid = this.activeChapterMeta.book_id;
          const chNum = Number(this.activeChapterMeta.chapter.chapter_number);
          const pIdx = this.activePanelIdx + 1;
          const cur = this.progressDoc.books[bid] || { book_id: bid, chapter_number: chNum };
          const list = Array.isArray(cur.fidelity_ratings) ? cur.fidelity_ratings.slice() : [];
          const id = `fid_${bid.slice(0, 12)}_ch${chNum}_p${String(pIdx).padStart(2, "0")}`;
          const rest = list.filter((x) => x.id !== id);
          rest.unshift({ id, book_id: bid, chapter_number: chNum, panel_index: pIdx, verdict, device_name: this.cfg.deviceName, updated_at: new Date().toISOString() });
          cur.fidelity_ratings = rest.slice(0, 100);
          cur.updated_at = new Date().toISOString();
          this.progressDoc.books[bid] = cur;
          this.saveLocalProgress();
          document.querySelectorAll("[data-pwa-fidelity]").forEach((b) => b.classList.toggle("is-active", b === btn));
          await this.syncProgress("fidelity");
          this.toast(`✓ Đã đánh giá Ch.${chNum} #${pIdx} (${verdict}) · Sync V2!`);
        });
      });

      // V41.0: Story Codex sub-tabs & search
      this._codexSub = "characters";
      document.querySelectorAll("[data-pwa-codex-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._codexSub = btn.getAttribute("data-pwa-codex-tab") || "characters";
          document.querySelectorAll("[data-pwa-codex-tab]").forEach((b) => {
            b.classList.toggle("btn-primary", b === btn);
            b.classList.toggle("btn-secondary", b !== btn);
          });
          ["characters", "world", "arcs"].forEach((k) => {
            const el = document.getElementById("pwa-codex-" + k);
            if (el) el.hidden = k !== this._codexSub;
          });
        });
      });
      document.getElementById("pwa-codex-search")?.addEventListener("input", () => this.renderPwaCodex());
      document.getElementById("btn-pwa-zen")?.addEventListener("click", (ev) => {
        const on = document.body.classList.toggle("pwa-zen");
        ev.currentTarget.classList.toggle("is-active", on);
      });
      document.getElementById("btn-pwa-bookmark")?.addEventListener("click", async () => {
        if (!this.activeChapterMeta) { this.toast("Hãy mở một chương trước."); return; }
        const bid = this.activeChapterMeta.book_id;
        const chNum = Number(this.activeChapterMeta.chapter.chapter_number);
        const cur = this.progressDoc.books[bid] || { book_id: bid, chapter_number: chNum };
        const bms = Array.isArray(cur.bookmarks) ? cur.bookmarks.slice() : [];
        bms.unshift({ id: "bm_" + Date.now(), chapter_number: chNum, label: `Ch.${chNum} (${this.cfg.deviceName})`, created_at: new Date().toISOString() });
        cur.bookmarks = bms.slice(0, 50);
        cur.updated_at = new Date().toISOString();
        this.progressDoc.books[bid] = cur;
        this.saveLocalProgress();
        await this.syncProgress("bookmark");
        this.toast(`✓ Đã lưu dấu Ch.${chNum} (Sync V2).`);
      });
      document.getElementById("btn-cache-health")?.addEventListener("click", () => this.runCacheHealthCheck());
      this.initPwaWebAudioDSP();
      window.addEventListener("scroll", () => {
        const bar = document.getElementById("pwa-read-progress");
        const readView = document.getElementById("pwa-view-read");
        if (!bar || !readView || readView.hidden) return;
        const h = document.documentElement.scrollHeight - window.innerHeight;
        const pct = h > 0 ? Math.max(0, Math.min(100, (window.scrollY / h) * 100)) : 0;
        bar.style.width = pct.toFixed(1) + "%";
      }, { passive: true });

      const savedArtSync = localStorage.getItem("aki_pwa_art_sync");
      if (savedArtSync !== null) this.listenArtSync = savedArtSync === "1";
      const btnArtSync = document.getElementById("btn-pwa-art-sync");
      if (btnArtSync) {
        btnArtSync.classList.toggle("is-active", this.listenArtSync);
        btnArtSync.addEventListener("click", () => {
          this.listenArtSync = !this.listenArtSync;
          btnArtSync.classList.toggle("is-active", this.listenArtSync);
          localStorage.setItem("aki_pwa_art_sync", this.listenArtSync ? "1" : "0");
          const aEl = document.getElementById("pwa-audio");
          if (this.listenArtSync && aEl) this.syncListenPanel(Number(aEl.currentTime || 0), Number(aEl.duration || 0), true);
          this.toast(this.listenArtSync ? "🔄 Đã bật tự động đổi tranh theo lời đọc." : "Đã khóa giữ nguyên ảnh hiện tại.");
        });
      }
      document.getElementById("pwa-listen-art-wrap")?.addEventListener("click", () => {
        if (this.activeUnpacked && this.activeUnpacked.panels.length) {
          const idx = this.activeListenPanelIdx >= 0 ? this.activeListenPanelIdx : this.activePanelIdx;
          this.showPanel(idx);
          this.switchTab("cinema");
        }
      });

      const pwaKList = document.getElementById("pwa-karaoke-list");
      const btnPwaRes = document.getElementById("btn-pwa-resume-scroll");
      const markPwaManual = () => {
        this.manualScrollUntil = Date.now() + 8000;
        if (btnPwaRes && this.activeDisplayLineIdx >= 0) btnPwaRes.hidden = false;
      };
      pwaKList?.addEventListener("wheel", markPwaManual, { passive: true });
      pwaKList?.addEventListener("touchstart", markPwaManual, { passive: true });
      btnPwaRes?.addEventListener("click", () => {
        this.manualScrollUntil = 0;
        btnPwaRes.hidden = true;
        const activeEl = pwaKList?.querySelector(".k-line.is-active");
        if (activeEl && pwaKList) {
          const top = Math.max(0, activeEl.offsetTop - pwaKList.offsetTop - Math.floor((pwaKList.clientHeight - activeEl.clientHeight) / 2));
          pwaKList.scrollTo({ top, behavior: "smooth" });
        }
      });

      const closePwaModal = () => {
        document.getElementById("pwa-codex-modal-backdrop").hidden = true;
        document.getElementById("pwa-codex-modal").hidden = true;
      };
      document.getElementById("btn-pwa-modal-close")?.addEventListener("click", closePwaModal);
      document.getElementById("pwa-codex-modal-backdrop")?.addEventListener("click", closePwaModal);

      const btnAutoNext = document.getElementById("btn-pwa-autonext");
      btnAutoNext?.addEventListener("click", () => {
        this.autoNext = !this.autoNext;
        btnAutoNext.classList.toggle("is-active", this.autoNext);
        this.toast(this.autoNext ? "Đã bật Tự động chuyển chương." : "Đã tắt Tự động chuyển chương.");
      });

      // Touch swipe left/right in Cinema mode for iPhone & Tablet Android
      const cinemaFrame = document.querySelector(".cinema-frame");
      let touchStartX = 0;
      cinemaFrame?.addEventListener("touchstart", (ev) => {
        if (ev.touches && ev.touches[0]) touchStartX = ev.touches[0].clientX;
      }, { passive: true });
      cinemaFrame?.addEventListener("touchend", (ev) => {
        if (!ev.changedTouches || !ev.changedTouches[0]) return;
        const dx = ev.changedTouches[0].clientX - touchStartX;
        if (Math.abs(dx) >= 48) {
          this.showPanel(this.activePanelIdx + (dx < 0 ? 1 : -1));
        }
      }, { passive: true });
      document.getElementById("btn-pwa-to-listen").addEventListener("click", () => this.switchTab("listen"));
      document.getElementById("btn-pwa-to-cinema").addEventListener("click", () => this.switchTab("cinema"));

      document.getElementById("btn-connect-drive").addEventListener("click", () => this.connectGoogleDrive());
      document.getElementById("btn-refresh-library").addEventListener("click", () => this.loadLibraryIndex());
      document.getElementById("pwa-ch-search")?.addEventListener("input", () => this.renderLibraryCards());
      document.getElementById("btn-cache-all-offline")?.addEventListener("click", () => this.cacheAllChaptersOffline());

      const localInp = document.getElementById("input-local-akichap");
      document.getElementById("btn-open-local-akichap")?.addEventListener("click", () => localInp?.click());
      localInp?.addEventListener("change", async () => {
        const f = localInp.files && localInp.files[0];
        if (!f) return;
        try {
          this.releaseActiveMedia();
          const localKey = `./_offline/local/${f.name}`;
          const unpacked = await window.AkiZipReader.unpackAkiChapStream(f, localKey);
          this.activeUnpacked = unpacked;
          const ch = unpacked.chapter;
          this._lastCacheKey = `./_offline/${ch.book_id || "local"}/ch_${ch.chapter_number || 1}.akichap`;
          this.activeChapterMeta = { book_id: ch.book_id || "local", book_title: ch.book_title || f.name, chapter: ch };
          this.renderUnpackedChapter(unpacked);
          this.switchTab("listen");
          this.toast(`✓ Đã mở tệp cục bộ ${f.name} (${unpacked.storageMode})!`);
        } catch (e) {
          this.toast("Lỗi mở .akichap cục bộ: " + e.message);
        } finally {
          localInp.value = "";
        }
      });

      // V40.0 Offline Compact Dictionary (3,800 entries) on text selection in Read tab
      const pwaReadBody = document.getElementById("pwa-read-body");
      pwaReadBody?.addEventListener("mouseup", async () => {
        const sel = (window.getSelection && window.getSelection().toString() || "").trim().toLowerCase();
        if (sel.length < 2 || sel.length > 40) return;
        const dict = await this.loadCompactDict();
        if (dict && dict[sel]) {
          this.toast(`📖 ${sel}: ${dict[sel]}`);
        }
      });
      document.getElementById("btn-save-cfg").addEventListener("click", () => this.saveConfig());
      document.getElementById("btn-sync-progress-now").addEventListener("click", () => this.syncProgress("manual"));
      document.getElementById("btn-save-offline").addEventListener("click", () => this.saveActiveChapterOffline());

      document.getElementById("btn-pwa-prev-panel").addEventListener("click", () => this.showPanel(this.activePanelIdx - 1));
      document.getElementById("btn-pwa-next-panel").addEventListener("click", () => this.showPanel(this.activePanelIdx + 1));

      // Audio controls
      const audio = document.getElementById("pwa-audio");
      const seek = document.getElementById("pwa-seek");
      const btnPlay = document.getElementById("btn-pwa-play");
      const btnCinemaPlay = document.getElementById("btn-pwa-cinema-play");
      const togglePlay = async () => {
        if (!audio.src) { this.toast("Hãy mở một chương trước khi phát."); return; }
        if (audio.paused) { await audio.play().catch(() => {}); }
        else { audio.pause(); }
      };
      btnPlay.addEventListener("click", togglePlay);
      btnCinemaPlay?.addEventListener("click", togglePlay);
      document.getElementById("btn-pwa-rew").addEventListener("click", () => {
        audio.currentTime = Math.max(0, (audio.currentTime || 0) - 15);
        this.syncLineHighlight(audio.currentTime, true);
        this.recordProgress(true);
      });
      document.getElementById("btn-pwa-fwd").addEventListener("click", () => {
        audio.currentTime = Math.min(audio.duration || 99999, (audio.currentTime || 0) + 30);
        this.syncLineHighlight(audio.currentTime, true);
      });
      document.getElementById("pwa-speed").addEventListener("change", (e) => {
        audio.playbackRate = Number(e.target.value) || 1;
      });
      document.getElementById("pwa-sleep").addEventListener("change", (e) => {
        window.clearTimeout(this.sleepTimer);
        this.sleepUntilChapterEnd = false;
        if (e.target.value === "chapter") {
          this.sleepUntilChapterEnd = true;
          this.toast("Đã hẹn dừng khi hết chương này.");
          return;
        }
        const mins = Number(e.target.value) || 0;
        if (mins > 0) {
          this.sleepTimer = window.setTimeout(() => audio.pause(), mins * 60000);
          this.toast(`Đã hẹn giờ ngủ sau ${mins} phút.`);
        }
      });
      seek.addEventListener("input", () => {
        if (audio.duration) {
          const next = (Number(seek.value) / 100) * audio.duration;
          const rewound = next + 5 < audio.currentTime;
          audio.currentTime = next;
          this.syncLineHighlight(next, true);
          if (rewound) this.recordProgress(true);
        }
      });
      audio.addEventListener("play", () => {
        btnPlay.textContent = "⏸";
        if (btnCinemaPlay) btnCinemaPlay.textContent = "⏸ Dừng";
        this.updateMediaSession();
        this.startPwaWordLoop(audio);
      });
      audio.addEventListener("pause", () => {
        btnPlay.textContent = "▶";
        if (btnCinemaPlay) btnCinemaPlay.textContent = "▶ Phát";
        this.stopPwaWordLoop();
        this.recordProgress(false);
        this.syncProgress("pause");
      });
      audio.addEventListener("ended", async () => {
        btnPlay.textContent = "▶";
        if (btnCinemaPlay) btnCinemaPlay.textContent = "▶ Phát";
        if (this.sleepUntilChapterEnd) {
          this.sleepUntilChapterEnd = false;
          document.getElementById("pwa-sleep").value = "0";
          this.toast("Đã dừng theo hẹn giờ hết chương.");
          return;
        }
        if (this.autoNext && this.activeChapterMeta && this.libraryIndex) {
          const b = (this.libraryIndex.books || []).find((x) => x.book_id === this.activeChapterMeta.book_id);
          if (b && Array.isArray(b.chapters)) {
            const curNum = Number(this.activeChapterMeta.chapter.chapter_number);
            const nextCh = b.chapters.find((c) => Number(c.chapter_number) > curNum);
            if (nextCh) {
              this.toast(`⏭ Tự chuyển sang Ch.${nextCh.chapter_number}…`);
              await this.openAkiChap(b, nextCh, "listen");
              audio.play().catch(() => {
                this.toast("iOS/Trình duyệt tạm khóa tự phát nền — bấm ▶ trên màn hình khóa để tiếp tục.");
              });
            }
          }
        }
      });
      audio.addEventListener("loadedmetadata", () => {
        document.getElementById("pwa-dur").textContent = fmtTime(audio.duration);
        this.syncListenPanel(Number(audio.currentTime || 0), Number(audio.duration || 0), true);
      });
      audio.addEventListener("seeked", () => {
        this.syncLineHighlight(Number(audio.currentTime || 0), true);
      });
      audio.addEventListener("timeupdate", () => {
        const cur = Number(audio.currentTime || 0);
        const dur = Number(audio.duration || 0);
        document.getElementById("pwa-cur").textContent = fmtTime(cur);
        if (dur > 0) {
          seek.value = String((cur / dur) * 100);
          document.getElementById("pwa-dur").textContent = fmtTime(dur);
          // V39.0: Preload next chapter from CacheStorage when <= 20s remaining for zero-stutter transition on iPhone/Tablet
          if (this.autoNext && dur - cur <= 20 && dur - cur > 2) {
            this.maybePreloadNextChapter();
          }
        }
        this.syncLineHighlight(cur, false);
      });

      // Event-driven progress sync on visibilitychange & pagehide
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
          this.recordProgress(false);
          this.syncProgress("visibilitychange");
        }
      });
      window.addEventListener("pagehide", () => {
        this.recordProgress(false);
        this.syncProgress("pagehide");
      });

      document.getElementById("btn-jump-other-device").addEventListener("click", async () => {
        const cp = this._otherDeviceCheckpoint;
        if (!cp) return;
        const needOpen = !this.activeChapterMeta || Number(this.activeChapterMeta.chapter.chapter_number) !== Number(cp.chapter_number);
        if (needOpen && this.libraryIndex && Array.isArray(this.libraryIndex.books)) {
          let targetBook = null, targetCh = null;
          for (const b of this.libraryIndex.books) {
            const found = (b.chapters || []).find((c) => Number(c.chapter_number) === Number(cp.chapter_number));
            if (found) { targetBook = b; targetCh = found; break; }
          }
          if (targetBook && targetCh) {
            await this.openAkiChap(targetBook, targetCh, "listen");
          }
        }
        const audioEl = document.getElementById("pwa-audio");
        if (audioEl && audioEl.src) {
          const applySeek = () => {
            audioEl.currentTime = Number(cp.current_sec || 0);
            this.switchTab("listen");
            this.toast(`Đã quay lại Ch.${cp.chapter_number} (${fmtTime(cp.current_sec)}) từ ${cp.device_name}`);
          };
          if (audioEl.readyState >= 1) applySeek();
          else audioEl.addEventListener("loadedmetadata", applySeek, { once: true });
        }
      });
    },

    async connectGoogleDrive() {
      if (this.cfg.apiBase !== "https://www.googleapis.com") {
        this.accessToken = this.accessToken || "mock-token";
        await this.loadLibraryIndex();
        return;
      }
      if (!this.cfg.clientId) {
        this.switchTab("cloud");
        this.toast("Hãy nhập Google OAuth Client ID (scope drive.file) trước.");
        return;
      }
      if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "https://accounts.google.com/gsi/client";
          s.onload = resolve;
          s.onerror = () => reject(new Error("Không tải được Google Identity Services"));
          document.head.appendChild(s);
        }).catch((e) => this.toast(e.message));
      }
      if (window.google && window.google.accounts && window.google.accounts.oauth2) {
        const tc = window.google.accounts.oauth2.initTokenClient({
          client_id: this.cfg.clientId,
          scope: DRIVE_SCOPE,
          callback: async (resp) => {
            if (resp && resp.access_token) {
              this.accessToken = resp.access_token;
              this.toast("✓ Đã kết nối Google Drive 5TB (scope drive.file)!");
              await this.loadLibraryIndex();
              await this.syncProgress("login");
            }
          }
        });
        tc.requestAccessToken();
      }
    },

    async driveFetch(path, opts) {
      const headers = Object.assign({}, (opts && opts.headers) || {});
      if (this.accessToken) headers["Authorization"] = "Bearer " + this.accessToken;
      return fetch(this.cfg.apiBase + path, Object.assign({}, opts, { headers }));
    },

    async findDriveFileByName(name) {
      const q = encodeURIComponent(`name='${name}' and trashed=false`);
      const r = await this.driveFetch(`/drive/v3/files?q=${q}&fields=files(id,name,appProperties)`);
      if (!r.ok) throw new Error("Drive list HTTP " + r.status);
      const data = await r.json();
      return (data.files && data.files[0]) || null;
    },

    async loadCompactDict() {
      if (this._compactDict) return this._compactDict;
      try {
        const r = await fetch("./dict_compact.json");
        if (r.ok) this._compactDict = await r.json();
      } catch (_) {}
      return this._compactDict || null;
    },

    releaseActiveMedia() {
      this.stopPwaWordLoop();
      if (this._depthRenderer) this._depthRenderer.stop();
      const dCanvas = document.getElementById("pwa-cinema-depth-canvas");
      if (dCanvas) dCanvas.hidden = true;
      const audio = document.getElementById("pwa-audio");
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      const lImg = document.getElementById("pwa-listen-img");
      const cImg = document.getElementById("pwa-cinema-img");
      if (lImg) lImg.src = "./icon.svg";
      if (cImg) { cImg.src = "./icon.svg"; cImg.hidden = false; }
      if (this.activeUnpacked) {
        this.activeUnpacked.revokeAll();
        this.activeUnpacked = null;
      }
      this._lastRawBuffer = null;
    },

    async loadLibraryIndex() {
      const pill = document.getElementById("pwa-net-pill");
      let idx = null;
      let authExpired = false;
      try {
        if (this.accessToken) {
          const f = await this.findDriveFileByName("library_index.json");
          if (f && f.id) {
            const resp = await this.driveFetch(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`);
            if (resp.status === 401) {
              authExpired = true;
            } else if (resp.ok) {
              idx = await resp.json();
              const cache = await caches.open(AKICHAP_CACHE);
              await cache.put("./_offline/library_index.json", new Response(JSON.stringify(idx), { headers: { "Content-Type": "application/json" } }));
              if (pill) pill.textContent = "☁ Drive Online";
            }
          }
        }
      } catch (err) {
        if (String(err && err.message || "").includes("401")) authExpired = true;
      }

      if (authExpired) {
        this.accessToken = "";
        this.toast("Phiên Google Drive đã hết hạn — hãy bấm Kết nối Google Drive lại.");
      }

      if (!idx) {
        try {
          const cache = await caches.open(AKICHAP_CACHE);
          const cached = await cache.match("./_offline/library_index.json");
          if (cached) {
            idx = await cached.json();
            if (pill) pill.textContent = "✈ Chế độ Offline";
          }
        } catch (_) {}
      }

      if (idx) {
        this.libraryIndex = idx;
        await this.renderLibraryCards();
        const savedBook = idx.books && idx.books[0] && this.progressDoc.books && this.progressDoc.books[idx.books[0].book_id];
        if (savedBook) this.renderOtherDeviceBanner(savedBook);
        // Pre-warm Story Codex in CacheStorage so Tab 6 Bách khoa works 100% offline immediately!
        this.loadPwaCodex(true).catch(() => {});
      } else {
        const grid = document.getElementById("pwa-chapter-grid");
        if (grid) {
          grid.innerHTML = "";
          const em = document.createElement("div");
          em.className = "muted";
          em.textContent = "Bấm \"☁ Kết nối Google Drive\" để tải thư viện 31 chương, hoặc \"📂 Mở tệp .akichap\" trực tiếp không cần mạng.";
          grid.appendChild(em);
        }
      }
    },

    async renderLibraryCards() {
      const grid = document.getElementById("pwa-chapter-grid");
      if (!grid || !this.libraryIndex) return;
      const q = (document.getElementById("pwa-ch-search")?.value || "").trim().toLowerCase();
      const cache = await caches.open(AKICHAP_CACHE);
      grid.innerHTML = "";
      const books = this.libraryIndex.books || [];
      if (books.length > 0) {
        document.getElementById("pwa-hero-title").textContent = books[0].title || "Thư viện AKI Cloud";
      }
      const opfsKeys = new Set((await window.AkiZipReader.listOpfsChapters()).map((x) => x.key));
      for (const b of books) {
        for (const ch of (b.chapters || [])) {
          const hay = `${b.title} ch.${ch.chapter_number} ${ch.chapter_title || ""}`.toLowerCase();
          if (q && !hay.includes(q)) continue;
          const cacheKey = `./_offline/${b.book_id}/ch_${ch.chapter_number}.akichap`;
          const isCached = opfsKeys.has(window.AkiZipReader.sanitizeKey(cacheKey)) || Boolean(await cache.match(cacheKey));
          const card = document.createElement("div");
          card.className = "ch-card";
          const title = document.createElement("div");
          title.className = "ch-card-title";
          title.textContent = `${b.title} · Ch.${ch.chapter_number}`;
          const meta = document.createElement("div");
          meta.className = "ch-card-meta";
          const mb = ((ch.bytes || 0) / (1024 * 1024)).toFixed(1);
          meta.textContent = `${ch.chapter_title || ""} · ${ch.panels_count || 0} tranh · ${fmtTime(ch.duration_sec)} · ${mb} MB ${isCached ? "· ✓ Offline" : ""}`;
          const actions = document.createElement("div");
          actions.className = "ch-card-actions";
          const btnOpen = document.createElement("button");
          btnOpen.type = "button";
          btnOpen.className = "btn btn-primary btn-sm";
          btnOpen.textContent = isCached ? "▶ Mở (Offline)" : "☁ Tải & Mở";
          btnOpen.addEventListener("click", () => this.openAkiChap(b, ch, "listen"));
          const btnCinema = document.createElement("button");
          btnCinema.type = "button";
          btnCinema.className = "btn btn-secondary btn-sm";
          btnCinema.textContent = "🎬 Cinema";
          btnCinema.addEventListener("click", () => this.openAkiChap(b, ch, "cinema"));
          actions.append(btnOpen, btnCinema);
          card.append(title, meta, actions);
          grid.appendChild(card);
        }
      }
      if (!grid.childNodes.length) {
        const em = document.createElement("div");
        em.className = "muted";
        em.textContent = "Không tìm thấy chương khớp từ khóa.";
        grid.appendChild(em);
      }
    },

    async fetchAkiChapResponse(book, ch) {
      const cacheKey = `./_offline/${book.book_id}/ch_${ch.chapter_number}.akichap`;
      // Fast-path 1: Already unpacked in OPFS disk? Zero network!
      const opfsHit = await window.AkiZipReader.openFromOpfs(cacheKey);
      if (opfsHit) {
        document.getElementById("pwa-net-pill").textContent = "✈ Offline (OPFS)";
        return { unpacked: opfsHit, fromCache: true, cacheKey };
      }
      // Fast-path 2: CacheStorage offline copy -> stream via fflate into OPFS!
      const cache = await caches.open(AKICHAP_CACHE);
      const cached = await cache.match(cacheKey);
      if (cached) {
        document.getElementById("pwa-net-pill").textContent = "✈ Cache → OPFS";
        const unpacked = await window.AkiZipReader.unpackAkiChapStream(cached, cacheKey);
        return { unpacked, fromCache: true, cacheKey };
      }
      if (!ch.file_id && !ch.download_url) {
        throw new Error("Chương chưa có file_id từ Google Drive.");
      }
      const url = ch.download_url || `${this.cfg.apiBase}/drive/v3/files/${encodeURIComponent(ch.file_id)}?alt=media`;
      const headers = this.accessToken ? { Authorization: "Bearer " + this.accessToken } : {};
      const resp = await fetch(url, { headers });
      if (!resp.ok) throw new Error("Tải .akichap thất bại: HTTP " + resp.status);
      // Stream directly through fflate -> OPFS without buffering full ~25 MB ArrayBuffer in JS Heap!
      const unpacked = await window.AkiZipReader.unpackAkiChapStream(resp, cacheKey);
      return { unpacked, fromCache: unpacked.storageMode === "opfs_fflate_stream", cacheKey };
    },

    async openAkiChap(book, ch, targetTab) {
      this.toast(`Đang mở Ch.${ch.chapter_number} (fflate + OPFS)…`);
      try {
        this.releaseActiveMedia();
        const { unpacked, fromCache, cacheKey } = await this.fetchAkiChapResponse(book, ch);
        this._lastCacheKey = cacheKey;
        this.activeChapterMeta = { book_id: book.book_id, book_title: book.title, chapter: ch };
        this.activeUnpacked = unpacked;
        this.renderUnpackedChapter(unpacked);
        const btnOff = document.getElementById("btn-save-offline");
        if (btnOff) btnOff.textContent = fromCache ? `✓ Đã lưu Offline (${unpacked.storageMode})` : "⬇ Lưu offline chương này (~20 MB)";

        const saved = this.progressDoc.books && this.progressDoc.books[book.book_id];
        const audio = document.getElementById("pwa-audio");
        if (saved && Number(saved.chapter_number) === Number(ch.chapter_number) && saved.current_sec > 0 && audio) {
          audio.addEventListener("loadedmetadata", () => {
            if (saved.current_sec < audio.duration) audio.currentTime = saved.current_sec;
          }, { once: true });
        }
        this.renderOtherDeviceBanner(saved);
        this.switchTab(targetTab || "listen");
        this.toast(fromCache ? `✓ Ch.${ch.chapter_number} sẵn sàng (${unpacked.storageMode})!` : `✓ Đã tải & giải nén Ch.${ch.chapter_number}!`);
      } catch (e) {
        this.toast("Lỗi mở .akichap: " + e.message);
      }
    },

    renderUnpackedChapter(unpacked) {
      const ch = unpacked.chapter;
      // Read (100% Unicode NFC normalized)
      document.getElementById("pwa-read-title").textContent = nfc(`Ch.${ch.chapter_number} · ${ch.book_title || ""}`);
      document.getElementById("pwa-read-heading").textContent = nfc(ch.chapter_title || `Chương ${ch.chapter_number}`);
      const body = document.getElementById("pwa-read-body");
      body.innerHTML = "";
      const paras = Array.isArray(ch.paragraphs) ? ch.paragraphs.map(nfc) : [];
      const headNorm = nfc(ch.chapter_title || "").trim().toLowerCase();
      if (paras.length > 1 && String(paras[0] || "").trim().toLowerCase() === headNorm) paras.shift();
      paras.forEach((line) => {
        const p = document.createElement("p");
        p.textContent = line;
        body.appendChild(p);
      });

      // Listen (with V42.0 Live Panel Sync + Micro-Split Display Merge)
      document.getElementById("pwa-listen-title").textContent = nfc(ch.chapter_title || `Chương ${ch.chapter_number}`);
      this.activeListenPanelIdx = -1;
      this.activeLineIdx = -1;
      this.activeDisplayLineIdx = -1;
      this.manualScrollUntil = 0;
      const btnRes = document.getElementById("btn-pwa-resume-scroll");
      if (btnRes) btnRes.hidden = true;
      const img = document.getElementById("pwa-listen-img");
      const pBadge = document.getElementById("pwa-listen-panel-badge");
      if (unpacked.panels[0] && unpacked.panels[0].image_url) {
        img.src = unpacked.panels[0].image_url;
      }
      if (pBadge) {
        pBadge.hidden = unpacked.panels.length === 0;
        if (unpacked.panels.length) pBadge.textContent = `🖼 Tranh 1 / ${unpacked.panels.length}`;
      }
      const audio = document.getElementById("pwa-audio");
      if (unpacked.audioBlobUrl) {
        audio.src = unpacked.audioBlobUrl;
        audio.load();
      }
      const kList = document.getElementById("pwa-karaoke-list");
      kList.innerHTML = "";
      const timings = ch.line_timings || [];
      const wTimings = Array.isArray(ch.word_timings) ? ch.word_timings : [];
      this._pwaWordTimings = wTimings;
      this._pwaActiveWordIdx = -1;
      this.displayTimings = mergeMicroSplitLines(timings);
      const useRaw = wTimings.length > 0;
      const rows = useRaw ? timings.map((lt, i) => ({
        speaker: nfc(lt.speaker || ""),
        voice_name: nfc(lt.voice_name || (lt.speaker ? "VieNeu" : "Piper Ngọc Ngạn")),
        text: nfc(lt.text || ""),
        start_sec: Number(lt.start_sec || 0),
        end_sec: Number(lt.end_sec || 0),
        orig_indices: [i]
      })) : this.displayTimings;

      const wByLine = new Map();
      wTimings.forEach((w, wi) => {
        const li = Number(w.line_index ?? 0);
        if (!wByLine.has(li)) wByLine.set(li, []);
        wByLine.get(li).push({ ...w, _wi: wi });
      });
      document.getElementById("pwa-lines-count").textContent = useRaw
        ? `${timings.length} câu · ✨ ${wTimings.length} từ`
        : `${rows.length} đoạn thoại`;
      rows.forEach((lt, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "k-line";
        btn.dataset.dispIdx = String(idx);
        btn.dataset.idx = String(lt.orig_indices[0]);
        const m = document.createElement("div");
        m.className = "k-meta";
        m.innerHTML = `<span></span><span></span>`;
        if (lt.speaker) {
          m.children[0].className = "k-spk-char";
          m.children[0].textContent = `🎭 ${lt.speaker} · ${lt.voice_name}`;
        } else {
          m.children[0].className = "k-spk-narr";
          m.children[0].textContent = `🎙 Người dẫn chuyện · ${lt.voice_name}`;
        }
        m.children[1].textContent = fmtTime(lt.start_sec);
        const t = document.createElement("div");
        const lw = useRaw ? wByLine.get(lt.orig_indices[0]) : null;
        if (lw && lw.length) {
          lw.forEach((w) => {
            const sp = document.createElement("span");
            sp.className = "kw";
            sp.dataset.wi = String(w._wi);
            sp.textContent = nfc(w.word) + " ";
            t.appendChild(sp);
          });
        } else {
          t.textContent = lt.text;
        }
        btn.append(m, t);
        btn.addEventListener("click", () => {
          this.manualScrollUntil = 0;
          if (btnRes) btnRes.hidden = true;
          if (audio.src) {
            audio.currentTime = Number(lt.start_sec || 0);
            this.syncLineHighlight(audio.currentTime, true);
            audio.play().catch(() => {});
          }
        });
        kList.appendChild(btn);
      });

      // Cinema + Initial Listen Art Sync
      document.getElementById("pwa-cinema-title").textContent = nfc(`Ch.${ch.chapter_number} · ${ch.chapter_title || ""}`);
      this.showPanel(0);
      this.syncListenPanel(0, Number(ch.duration_sec || 0), true);
    },

    startPwaWordLoop(audio) {
      this.stopPwaWordLoop();
      if (!audio || !this._pwaWordTimings || !this._pwaWordTimings.length) return;
      const tick = () => {
        if (audio.paused || audio.ended) return;
        const cur = Number(audio.currentTime || 0);
        let hit = -1;
        for (let i = 0; i < this._pwaWordTimings.length; i++) {
          const w = this._pwaWordTimings[i];
          if (cur >= Number(w.start_sec || 0) && cur <= Number(w.end_sec || 0) + 0.12) { hit = i; break; }
        }
        if (hit >= 0 && hit !== this._pwaActiveWordIdx) {
          this._pwaActiveWordIdx = hit;
          const kList = document.getElementById("pwa-karaoke-list");
          kList?.querySelectorAll(".kw.is-now").forEach((el) => el.classList.remove("is-now"));
          kList?.querySelector(`.kw[data-wi="${hit}"]`)?.classList.add("is-now");
        }
        this._pwaWordRaf = requestAnimationFrame(tick);
      };
      this._pwaWordRaf = requestAnimationFrame(tick);
    },

    stopPwaWordLoop() {
      if (this._pwaWordRaf) cancelAnimationFrame(this._pwaWordRaf);
      this._pwaWordRaf = 0;
    },

    showPanel(idx) {
      if (!this.activeUnpacked || !this.activeUnpacked.panels.length) return;
      const arr = this.activeUnpacked.panels;
      this.activePanelIdx = Math.max(0, Math.min(arr.length - 1, idx));
      const p = arr[this.activePanelIdx];
      const imgEl = document.getElementById("pwa-cinema-img");
      const canvasEl = document.getElementById("pwa-cinema-depth-canvas");
      if (p.depth_url && canvasEl && window.V40DepthRenderer) {
        if (!this._depthRenderer) this._depthRenderer = new window.V40DepthRenderer(canvasEl);
        if (imgEl) imgEl.hidden = true;
        canvasEl.hidden = false;
        this._depthRenderer.loadPair(p.image_url, p.depth_url).catch(() => {
          canvasEl.hidden = true;
          if (imgEl) { imgEl.hidden = false; imgEl.src = p.image_url || "./icon.svg"; }
        });
      } else {
        if (this._depthRenderer) this._depthRenderer.stop();
        if (canvasEl) canvasEl.hidden = true;
        if (imgEl) { imgEl.hidden = false; imgEl.src = p.image_url || "./icon.svg"; }
      }
      document.getElementById("pwa-cinema-counter").textContent = `${this.activePanelIdx + 1} / ${arr.length}`;
      const l0 = (p.lines && p.lines[0]) || null;
      document.getElementById("pwa-cinema-speaker").textContent = l0
        ? (l0.speaker ? nfc(`🎭 ${l0.speaker} (${l0.voice_name || "VieNeu"})`) : nfc(`🎙 Người dẫn chuyện · ${l0.voice_name || "Piper Ngọc Ngạn"}`))
        : "Khung cảnh";
      document.getElementById("pwa-cinema-text").textContent = nfc((p.lines || []).slice(0, 2).map((l) => l.text).join(" ") || `Khung ${this.activePanelIdx + 1}`);
    },

    syncListenPanel(curSec, durSec, force) {
      if (!this.activeUnpacked || !this.activeUnpacked.panels.length) return;
      const panels = this.activeUnpacked.panels;
      const timings = this.activeUnpacked.chapter.line_timings || [];
      const dur = Number(durSec || this.activeUnpacked.chapter.duration_sec || 0);
      const idx = resolveActivePanelIndex(curSec, dur, panels, timings);
      if (idx < 0 || idx >= panels.length) return;
      const badge = document.getElementById("pwa-listen-panel-badge");
      if (badge) {
        badge.hidden = false;
        badge.textContent = `🖼 Tranh ${idx + 1} / ${panels.length}`;
      }
      if (idx !== this.activePanelIdx) this.showPanel(idx);
      if (!this.listenArtSync) return;
      if (!force && idx === this.activeListenPanelIdx) return;
      this.activeListenPanelIdx = idx;
      const targetUrl = panels[idx] && panels[idx].image_url;
      const imgEl = document.getElementById("pwa-listen-img");
      if (imgEl && targetUrl && imgEl.src !== targetUrl) {
        imgEl.classList.add("is-fading");
        const pre = new Image();
        pre.onload = () => {
          if (this.activeListenPanelIdx === idx) {
            imgEl.src = targetUrl;
            window.requestAnimationFrame(() => imgEl.classList.remove("is-fading"));
          }
        };
        pre.onerror = () => {
          imgEl.src = targetUrl;
          imgEl.classList.remove("is-fading");
        };
        pre.src = targetUrl;
      }
      if (targetUrl) this.updateMediaSession(targetUrl);
    },

    syncLineHighlight(curSec, forceArt) {
      if (!this.activeUnpacked) return;
      const audio = document.getElementById("pwa-audio");
      const dur = Number((audio && audio.duration) || this.activeUnpacked.chapter.duration_sec || 0);
      this.syncListenPanel(curSec, dur, Boolean(forceArt));

      const timings = this.activeUnpacked.chapter.line_timings || [];
      if (!timings.length) return;
      let found = -1;
      for (let i = 0; i < timings.length; i++) {
        const st = Number(timings[i].start_sec || 0);
        const en = Number(timings[i].end_sec || st + 2);
        if (curSec >= st && curSec <= en + 0.45) { found = i; break; }
      }
      if (found < 0) {
        for (let i = timings.length - 1; i >= 0; i--) {
          if (curSec >= Number(timings[i].start_sec || 0)) { found = i; break; }
        }
      }
      if (found < 0 || (!forceArt && found === this.activeLineIdx)) return;
      this.activeLineIdx = found;
      const lt = timings[found];
      document.getElementById("pwa-voice-chip").textContent = lt.speaker ? nfc(`🎭 ${lt.speaker}`) : nfc(`🎙 ${lt.voice_name || "Piper Ngọc Ngạn"}`);
      const useRaw = this._pwaWordTimings && this._pwaWordTimings.length > 0;
      const dispIdx = useRaw ? found : this.displayTimings.findIndex((d) => d.orig_indices.includes(found));
      this.activeDisplayLineIdx = dispIdx;
      const kList = document.getElementById("pwa-karaoke-list");
      const btnRes = document.getElementById("btn-pwa-resume-scroll");
      if (kList && dispIdx >= 0) {
        kList.querySelectorAll(".k-line.is-active").forEach((el) => el.classList.remove("is-active"));
        const curEl = kList.querySelector(`.k-line[data-disp-idx="${dispIdx}"]`);
        if (curEl) {
          curEl.classList.add("is-active");
          const listenView = document.getElementById("pwa-view-listen");
          if (listenView && !listenView.hidden) {
            if (Date.now() >= this.manualScrollUntil) {
              if (btnRes) btnRes.hidden = true;
              const top = Math.max(0, curEl.offsetTop - kList.offsetTop - Math.floor((kList.clientHeight - curEl.clientHeight) / 2));
              kList.scrollTo({ top, behavior: "smooth" });
            } else if (btnRes) {
              btnRes.hidden = false;
            }
          }
        }
      }
    },

    async saveActiveChapterOffline() {
      if (!this._lastCacheKey) {
        this.toast("Hãy mở một chương trước khi lưu offline.");
        return;
      }
      const opfsHit = await window.AkiZipReader.openFromOpfs(this._lastCacheKey);
      if (opfsHit) {
        opfsHit.revokeAll();
        const btnOff = document.getElementById("btn-save-offline");
        if (btnOff) btnOff.textContent = "✓ Đã lưu Offline (OPFS)";
        this.toast("✓ Chương này đã nằm sẵn trong OPFS Offline! Tắt PC & tắt mạng vẫn nghe mượt.");
        await this.refreshOfflineList();
        await this.renderLibraryCards();
        return;
      }
      this.toast("Chương đang ở bộ nhớ tạm — hãy mở lại khi có mạng để lưu OPFS.");
    },

    async refreshOfflineList() {
      const box = document.getElementById("offline-cached-list");
      const sum = document.getElementById("offline-storage-summary");
      if (!box || !sum) return;
      const opfsList = await window.AkiZipReader.listOpfsChapters();
      let totalBytes = 0;
      box.innerHTML = "";
      for (const item of opfsList) {
        totalBytes += item.bytes;
        const row = document.createElement("div");
        row.className = "cached-row";
        const span = document.createElement("span");
        // Friendly OPFS label instead of raw hash key!
        let friendly = item.key;
        const mCh = item.key.match(/ch_(\d+)/i);
        if (mCh) {
          let bTitle = "Xích Tâm Tuần Thiên";
          if (this.libraryIndex && Array.isArray(this.libraryIndex.books)) {
            const hitB = this.libraryIndex.books.find((b) => item.key.includes(String(b.book_id).slice(0, 12)));
            if (hitB && hitB.title) bTitle = hitB.title;
          }
          friendly = `${nfc(bTitle)} · Ch.${mCh[1]}`;
        }
        span.textContent = `${friendly} · ${(item.bytes / (1024 * 1024)).toFixed(1)} MB (${item.files} tệp OPFS)`;
        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "btn btn-ghost btn-sm";
        btnDel.textContent = "Xóa";
        btnDel.addEventListener("click", async () => {
          await window.AkiZipReader.deleteOpfsChapter(item.key);
          await this.refreshOfflineList();
          await this.renderLibraryCards();
        });
        row.append(span, btnDel);
        box.appendChild(row);
      }
      let cacheCount = 0;
      if ("caches" in window) {
        const cache = await caches.open(AKICHAP_CACHE);
        const chReqs = (await cache.keys()).filter((r) => r.url.endsWith(".akichap"));
        cacheCount = chReqs.length;
        for (const req of chReqs) {
          const resp = await cache.match(req);
          const blob = resp ? await resp.blob() : null;
          const sz = blob ? blob.size : 0;
          totalBytes += sz;
          const row = document.createElement("div");
          row.className = "cached-row";
          const name = req.url.split("/").slice(-2).join("/");
          const span = document.createElement("span");
          span.textContent = `Cache · ${name} (${(sz / (1024 * 1024)).toFixed(1)} MB)`;
          const btnDel = document.createElement("button");
          btnDel.type = "button";
          btnDel.className = "btn btn-ghost btn-sm";
          btnDel.textContent = "Xóa";
          btnDel.addEventListener("click", async () => {
            await cache.delete(req);
            await this.refreshOfflineList();
            await this.renderLibraryCards();
          });
          row.append(span, btnDel);
          box.appendChild(row);
        }
      }
      let quotaNote = "";
      try {
        if (navigator.storage && navigator.storage.estimate) {
          const est = await navigator.storage.estimate();
          if (est.quota) quotaNote = ` · Hạn mức: ${(est.quota / (1024 * 1024)).toFixed(0)} MB`;
        }
      } catch (_) {}
      const pTag = this._persistGranted ? " · Persistent: Bật" : " · Persistent: Best-effort";
      sum.textContent = `Đang lưu offline: ${opfsList.length} chương OPFS + ${cacheCount} gói Cache · ${(totalBytes / (1024 * 1024)).toFixed(1)} MB${quotaNote}${pTag}`;
    },

    async runCacheHealthCheck() {
      if (!("caches" in window)) { this.toast("Trình duyệt không hỗ trợ CacheStorage."); return; }
      const cache = await caches.open(AKICHAP_CACHE);
      const reqs = (await cache.keys()).filter((r) => r.url.endsWith(".akichap"));
      let valid = 0, corrupt = 0;
      for (const req of reqs) {
        try {
          const resp = await cache.match(req);
          const buf = resp ? await resp.arrayBuffer() : null;
          if (buf && buf.byteLength > 1024) {
            const entries = window.AkiZipReader.parseZipStored(buf);
            if (entries.has("chapter.json")) valid++; else corrupt++;
          } else corrupt++;
        } catch (_) { corrupt++; }
      }
      this.toast(`🩺 Cache Health: ${valid}/${reqs.length} gói hợp lệ, ${corrupt} lỗi.`);
    },

    async maybePreloadNextChapter() {
      if (!this.activeChapterMeta || !this.libraryIndex) return;
      const b = (this.libraryIndex.books || []).find((x) => x.book_id === this.activeChapterMeta.book_id);
      if (!b || !Array.isArray(b.chapters)) return;
      const curNum = Number(this.activeChapterMeta.chapter.chapter_number);
      const nextCh = b.chapters.find((c) => Number(c.chapter_number) > curNum);
      if (!nextCh) return;
      const key = `./_offline/${b.book_id}/ch_${nextCh.chapter_number}.akichap`;
      if (this._preloadedKey === key) return;
      this._preloadedKey = key;
      try {
        const opfsHit = await window.AkiZipReader.openFromOpfs(key);
        if (opfsHit) { opfsHit.revokeAll(); return; }
        const { unpacked } = await this.fetchAkiChapResponse(b, nextCh);
        if (unpacked) unpacked.revokeAll();
      } catch (_) {}
    },

    initPwaWebAudioDSP() {
      const audio = document.getElementById("pwa-audio");
      const eqSel = document.getElementById("pwa-eq");
      const ambSel = document.getElementById("pwa-ambient");
      if (!audio || !eqSel || !ambSel) return;
      const dsp = { ctx: null, src: null, low: null, mid: null, high: null, comp: null, analyser: null, ambGain: null, ambNodes: [], duckTimer: null, ready: false };
      this._dsp = dsp;
      const ensure = () => {
        if (dsp.ready) { if (dsp.ctx && dsp.ctx.state === "suspended") dsp.ctx.resume().catch(() => {}); return true; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        try {
          dsp.ctx = new AC();
          dsp.src = dsp.ctx.createMediaElementSource(audio);
          dsp.low = dsp.ctx.createBiquadFilter(); dsp.low.type = "lowshelf"; dsp.low.frequency.value = 180;
          dsp.mid = dsp.ctx.createBiquadFilter(); dsp.mid.type = "peaking"; dsp.mid.frequency.value = 2400;
          dsp.high = dsp.ctx.createBiquadFilter(); dsp.high.type = "highshelf"; dsp.high.frequency.value = 6500;
          dsp.comp = dsp.ctx.createDynamicsCompressor(); dsp.comp.threshold.value = -20; dsp.comp.ratio.value = 3;
          dsp.analyser = dsp.ctx.createAnalyser(); dsp.analyser.fftSize = 256;
          dsp.src.connect(dsp.low); dsp.low.connect(dsp.mid); dsp.mid.connect(dsp.high);
          dsp.high.connect(dsp.comp); dsp.comp.connect(dsp.analyser); dsp.analyser.connect(dsp.ctx.destination);
          dsp.ambGain = dsp.ctx.createGain(); dsp.ambGain.gain.value = 0; dsp.ambGain.connect(dsp.ctx.destination);
          dsp.ready = true;
          return true;
        } catch (_) { return false; }
      };
      eqSel.addEventListener("change", () => {
        if (!ensure()) return;
        const p = eqSel.value;
        dsp.low.gain.value = p === "night_clear" ? -3.5 : (p === "warm_story" ? 3.5 : 0);
        dsp.mid.gain.value = p === "night_clear" ? 4.0 : (p === "warm_story" ? 1.2 : 0);
        dsp.high.gain.value = p === "night_clear" ? 2.0 : (p === "warm_story" ? -2.0 : 0);
      });
      ambSel.addEventListener("change", async () => {
        const mode = ambSel.value;
        dsp.ambNodes.forEach((n) => { try { n.stop?.(); n.disconnect?.(); } catch (_) {} });
        dsp.ambNodes = [];
        dsp.isDucked = false;
        if (dsp.duckTimer) { window.clearInterval(dsp.duckTimer); dsp.duckTimer = null; }
        if (mode === "off") { if (dsp.ambGain && dsp.ctx) dsp.ambGain.gain.setTargetAtTime(0, dsp.ctx.currentTime, 0.15); return; }
        if (!ensure()) return;
        dsp.ambCache = dsp.ambCache || {};
        let abuf = dsp.ambCache[mode] || null;
        if (!abuf) {
          try {
            const r = await fetch(`./ambient/${encodeURIComponent(mode)}.m4a`);
            if (r.ok) {
              abuf = await dsp.ctx.decodeAudioData(await r.arrayBuffer());
              dsp.ambCache[mode] = abuf;
            }
          } catch (_) {}
        }
        if (ambSel.value !== mode) return;
        const src = dsp.ctx.createBufferSource();
        if (abuf) {
          src.buffer = abuf;
          src.loop = true;
          src.connect(dsp.ambGain);
          src.start();
          dsp.ambNodes.push(src);
        } else {
          const buf = dsp.ctx.createBuffer(1, dsp.ctx.sampleRate * 2, dsp.ctx.sampleRate);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * 0.4;
          src.buffer = buf; src.loop = true;
          const flt = dsp.ctx.createBiquadFilter();
          flt.type = mode === "wind" ? "lowpass" : "bandpass";
          flt.frequency.value = mode === "wind" ? 420 : 1300;
          src.connect(flt); flt.connect(dsp.ambGain); src.start();
          dsp.ambNodes.push(src, flt);
        }
        const base = mode === "guqin" ? 0.14 : 0.18;
        const duck = base * 0.24;
        dsp.ambGain.gain.setTargetAtTime(base, dsp.ctx.currentTime, 0.2);
        const arr = new Uint8Array(dsp.analyser.fftSize);
        dsp.duckTimer = window.setInterval(() => {
          if (!dsp.analyser || !dsp.ambGain || !dsp.ctx) return;
          if (audio.paused) {
            if (dsp.isDucked) { dsp.isDucked = false; dsp.ambGain.gain.setTargetAtTime(base, dsp.ctx.currentTime, 0.22); }
            return;
          }
          dsp.analyser.getByteTimeDomainData(arr);
          let s = 0; for (let i = 0; i < arr.length; i++) { const v = (arr[i] - 128) / 128; s += v * v; }
          const rms = Math.sqrt(s / arr.length);
          const speaking = rms > 0.022;
          if (speaking !== dsp.isDucked) {
            dsp.isDucked = speaking;
            // Smooth 120ms attack / 650ms release Auto-Ducking
            dsp.ambGain.gain.setTargetAtTime(speaking ? duck : base, dsp.ctx.currentTime, speaking ? 0.04 : 0.22);
          }
        }, 60);
      });
    },

    async loadPwaCodex(silent) {
      const pill = document.getElementById("pwa-codex-pill");
      const book = (this.libraryIndex && this.libraryIndex.books && this.libraryIndex.books[0]) || null;
      const bid = (this.activeChapterMeta && this.activeChapterMeta.book_id) || (book && book.book_id) || "21b54b0dc81a8978c29454a4078bd8b8ee6a02b18776d68228f3736d121d8c68";
      const cacheKey = `./_offline/${bid}/codex_bundle.json`;

      // Fast-path: render immediately from in-memory or CacheStorage if available
      let doc = this._codexBundle && this._codexBundle.book_id === bid ? this._codexBundle : null;
      if (!doc && "caches" in window) {
        try {
          const cache = await caches.open(AKICHAP_CACHE);
          const hit = await cache.match(cacheKey);
          if (hit) {
            doc = await hit.json();
            this._codexBundle = doc;
            if (!silent) this.renderPwaCodex();
          }
        } catch (_) {}
      }

      // Network refresh from Google Drive (when connected)
      try {
        if (this.accessToken) {
          let fid = book && book.codex_file_id;
          if (!fid) {
            const f = await this.findDriveFileByName("codex_bundle.json");
            if (f && f.id) fid = f.id;
          }
          if (fid) {
            const r = await this.driveFetch(`/drive/v3/files/${encodeURIComponent(fid)}?alt=media`);
            if (r.ok) {
              const fresh = await r.json();
              doc = fresh;
              this._codexBundle = fresh;
              if (!silent) this.renderPwaCodex();
              if ("caches" in window) {
                caches.open(AKICHAP_CACHE)
                  .then((c) => c.put(cacheKey, new Response(JSON.stringify(fresh), { headers: { "Content-Type": "application/json" } })))
                  .catch(() => {});
              }
            }
          }
        }
      } catch (_) {}

      if (!doc) {
        if (!silent && pill) pill.textContent = "Chưa có codex_bundle.json — bấm ☁ Kết nối Google Drive hoặc chạy Sync-Drive-5TB.bat trên PC để đồng bộ Bách khoa.";
        return null;
      }
      this._codexBundle = doc;
      if (!silent) this.renderPwaCodex();
      return doc;
    },

    renderPwaCodex() {
      const doc = this._codexBundle;
      if (!doc) return;
      const maxCh = Number((this.activeChapterMeta && this.activeChapterMeta.chapter && this.activeChapterMeta.chapter.chapter_number) ||
        (this.progressDoc.books && this.progressDoc.books[doc.book_id] && this.progressDoc.books[doc.book_id].chapter_number) || 2495);
      const q = (document.getElementById("pwa-codex-search")?.value || "").trim().toLowerCase();

      const visChars = (doc.characters || []).filter((c) => Number(c.unlock_chapter || 1) <= maxCh);
      const hiddenCnt = (doc.characters || []).length - visChars.length;
      const pill = document.getElementById("pwa-codex-pill");
      if (pill) pill.textContent = `🔒 Chống spoiler ≤ Ch.${maxCh} · ${visChars.length} nhân vật (ẩn ${hiddenCnt} mục tương lai) · Hoạt động offline 100%`;

      // 1. Characters (100% Vietnamese + tap opens Character Detail Modal)
      const grid = document.getElementById("pwa-codex-char-grid");
      if (grid) {
        grid.innerHTML = "";
        visChars.filter((c) => !q || [c.name, c.role, c.tier_label, c.faction, c.realm, ...(c.aliases || [])].join(" ").toLowerCase().includes(q)).forEach((c) => {
          const card = document.createElement("div");
          card.className = "pwa-codex-card";
          const hd = document.createElement("div");
          hd.className = "pwa-codex-head";
          const im = document.createElement("img");
          im.className = "pwa-codex-portrait";
          im.alt = nfc(c.name);
          im.src = c.portrait_data_uri || monogramUri(c.name, c.gender);
          const info = document.createElement("div");
          const nm = document.createElement("strong");
          nm.textContent = nfc(c.name);
          const sub = document.createElement("div");
          sub.className = "muted";
          sub.textContent = nfc(`${c.role || ""}${c.tier_label ? " · " + c.tier_label : ""} · ${c.realm || ""}`);
          info.append(nm, sub);
          hd.append(im, info);
          const bio = document.createElement("div");
          bio.textContent = nfc(c.bio || "");
          card.append(hd, bio);
          card.addEventListener("click", () => this.openPwaCharacterModal(c, visChars, doc.relationships || [], maxCh));
          grid.appendChild(card);
        });
      }

      // 2. Relationship SVG (clipped circular Canon portraits inside every node + outer radial pill labels + color legend!)
      const rBox = document.getElementById("pwa-codex-rel-graph");
      if (rBox) {
        const visSet = new Set(visChars.map((c) => c.id));
        const byId = new Map(visChars.map((c) => [c.id, c]));
        const rels = (doc.relationships || []).filter((r) => Number(r.unlock_chapter || 1) <= maxCh && visSet.has(r.source) && visSet.has(r.target));
        const ids = Array.from(new Set(rels.flatMap((r) => [r.source, r.target])));
        rBox.innerHTML = "";
        if (ids.length >= 2) {
          const leg = document.createElement("div");
          leg.className = "pwa-rel-legend";
          leg.innerHTML = `<span><i class="pwa-rel-dot" style="background:#34d399"></i>Đồng minh</span><span><i class="pwa-rel-dot" style="background:#e5b869"></i>Gia tộc/Sư đồ</span><span><i class="pwa-rel-dot" style="background:#f87171"></i>Đối địch</span><span><i class="pwa-rel-dot" style="background:#c084fc"></i>Phức tạp</span>`;
          rBox.appendChild(leg);

          const W = 720, H = 370, cx = W / 2, cy = H / 2;
          const ns = "http://www.w3.org/2000/svg";
          const svg = document.createElementNS(ns, "svg");
          svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
          const pos = new Map();
          const angMap = new Map();
          pos.set(ids[0], { x: cx, y: cy });
          ids.slice(1).forEach((id, i) => {
            const ang = (2 * Math.PI * i) / (ids.length - 1) - Math.PI / 2;
            angMap.set(id, ang);
            pos.set(id, { x: cx + Math.cos(ang) * 245, y: cy + Math.sin(ang) * 124 });
          });

          const defs = document.createElementNS(ns, "defs");
          ids.forEach((id, i) => {
            const p = pos.get(id);
            const r = i === 0 ? 25 : 19;
            const cp = document.createElementNS(ns, "clipPath");
            cp.setAttribute("id", `pwa-rel-clip-${i}`);
            const cc = document.createElementNS(ns, "circle");
            cc.setAttribute("cx", p.x); cc.setAttribute("cy", p.y); cc.setAttribute("r", String(r - 2));
            cp.appendChild(cc);
            defs.appendChild(cp);
          });
          svg.appendChild(defs);

          const edgeG = document.createElementNS(ns, "g");
          const nodeG = document.createElementNS(ns, "g");
          const eCol = { family: "#e5b869", faction: "#e5b869", ally: "#34d399", enemy: "#f87171", complex: "#c084fc" };
          rels.forEach((r) => {
            const a = pos.get(r.source), b = pos.get(r.target);
            const col = eCol[r.type] || "#94a3b8";
            if (r.source === ids[0] || r.target === ids[0]) {
              const ln = document.createElementNS(ns, "line");
              ln.setAttribute("x1", a.x); ln.setAttribute("y1", a.y); ln.setAttribute("x2", b.x); ln.setAttribute("y2", b.y);
              ln.setAttribute("stroke", col); ln.setAttribute("stroke-width", "1.9"); ln.setAttribute("stroke-opacity", "0.75");
              edgeG.appendChild(ln);
            } else {
              const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
              let dx = mx - cx, dy = my - cy;
              if (Math.hypot(dx, dy) < 32) { dx = -(b.y - a.y); dy = (b.x - a.x); }
              const nd = Math.hypot(dx, dy) || 1;
              const pth = document.createElementNS(ns, "path");
              pth.setAttribute("d", `M ${a.x} ${a.y} Q ${mx + (dx / nd) * 75} ${my + (dy / nd) * 52} ${b.x} ${b.y}`);
              pth.setAttribute("fill", "none"); pth.setAttribute("stroke", col);
              pth.setAttribute("stroke-width", "1.5"); pth.setAttribute("stroke-dasharray", "4 3");
              edgeG.appendChild(pth);
            }
          });
          ids.forEach((id, i) => {
            const p = pos.get(id);
            const ch = byId.get(id);
            const isC = i === 0;
            const r = isC ? 25 : 19;
            const g = document.createElementNS(ns, "g");
            g.style.cursor = "pointer";
            const c = document.createElementNS(ns, "circle");
            c.setAttribute("cx", p.x); c.setAttribute("cy", p.y); c.setAttribute("r", String(r));
            c.setAttribute("fill", isC ? "#2a2214" : "#182336"); c.setAttribute("stroke", "#e5b869"); c.setAttribute("stroke-width", isC ? "2.6" : "1.8");
            const im = document.createElementNS(ns, "image");
            im.setAttribute("href", (ch && ch.portrait_data_uri) || monogramUri(ch?.name || id, ch?.gender));
            im.setAttribute("x", String(p.x - r + 2)); im.setAttribute("y", String(p.y - r + 2));
            im.setAttribute("width", String((r - 2) * 2)); im.setAttribute("height", String((r - 2) * 2));
            im.setAttribute("preserveAspectRatio", "xMidYMid slice");
            im.setAttribute("clip-path", `url(#pwa-rel-clip-${i})`);

            const nm = nfc(ch?.name || id);
            const nameW = Math.max(66, nm.length * 6.3 + 12);
            let nx = p.x, ny = p.y + r + 15;
            if (!isC) {
              const ang = angMap.get(id) || 0;
              if (Math.sin(ang) < -0.45) ny = p.y - r - 8;
              else if (Math.sin(ang) > 0.45) ny = p.y + r + 16;
              else { nx = p.x + (Math.cos(ang) >= 0 ? (r + nameW / 2 + 6) : -(r + nameW / 2 + 6)); ny = p.y + 4; }
              nx = Math.max(nameW / 2 + 4, Math.min(W - nameW / 2 - 4, nx));
            }
            const pill = document.createElementNS(ns, "rect");
            pill.setAttribute("x", String(nx - nameW / 2)); pill.setAttribute("y", String(ny - 11));
            pill.setAttribute("width", String(nameW)); pill.setAttribute("height", "17"); pill.setAttribute("rx", "5");
            pill.setAttribute("fill", isC ? "#e5b869" : "#0b111d"); pill.setAttribute("fill-opacity", "0.94");
            const t = document.createElementNS(ns, "text");
            t.setAttribute("x", String(nx)); t.setAttribute("y", String(ny + 1)); t.setAttribute("text-anchor", "middle");
            t.setAttribute("fill", isC ? "#141008" : "#edf1f7"); t.setAttribute("font-size", "10.2"); t.setAttribute("font-weight", "700");
            t.textContent = nm;
            g.append(c, im, pill, t);
            g.addEventListener("click", () => { if (ch) this.openPwaCharacterModal(ch, visChars, doc.relationships || [], maxCh); });
            nodeG.appendChild(g);
          });
          svg.append(edgeG, nodeG);
          rBox.appendChild(svg);
        }
      }

      // 3. World + Visual Cultivation Ladder
      const wBox = document.getElementById("pwa-codex-world");
      if (wBox) {
        wBox.innerHTML = "";
        const w = doc.world || {};
        const ov = document.createElement("div");
        ov.className = "settings-card";
        ov.textContent = nfc(w.overview || "");
        wBox.appendChild(ov);

        const ladder = (w.cultivation_ladder || []).filter((x) => Number(x.unlock_chapter || 1) <= maxCh);
        if (ladder.length) {
          let curSt = 1;
          ladder.forEach((s) => { if (Number(s.protagonist_reach_chapter || 1) <= maxCh) curSt = Number(s.stage || 1); });
          const sec = document.createElement("div");
          sec.className = "settings-card";
          const h = document.createElement("h3"); h.textContent = `🏔 Thang Cảnh Giới (Khương Vọng tại Ch.${maxCh})`;
          const row = document.createElement("div"); row.className = "pwa-realm-ladder";
          ladder.forEach((s) => {
            const st = document.createElement("div");
            st.className = "pwa-realm-step" + (Number(s.stage) === curSt ? " is-current" : "");
            st.innerHTML = `<div class="muted" style="font-size:10px">Bậc ${s.stage}${Number(s.stage) === curSt ? " · 📍 Hiện tại" : ""}</div><strong></strong>`;
            st.querySelector("strong").textContent = nfc(s.name || "");
            row.appendChild(st);
          });
          sec.append(h, row);
          wBox.appendChild(sec);
        }

        [["⚡ Hệ thống Tu luyện", w.cultivation_realms], ["🏯 Thế lực", w.factions], ["🧭 Địa danh", w.locations], ["🗡 Bảo vật", w.artifacts_and_terms]].forEach(([t, arr]) => {
          const items = (arr || []).filter((x) => Number(x.unlock_chapter || 1) <= maxCh);
          if (!items.length) return;
          const sec = document.createElement("div");
          sec.className = "settings-card";
          const h = document.createElement("h3"); h.textContent = t;
          sec.appendChild(h);
          items.forEach((it) => {
            const row = document.createElement("p");
            row.className = "muted";
            row.textContent = nfc(`• ${it.name} (Ch.${it.unlock_chapter}): ${it.desc}`);
            sec.appendChild(row);
          });
          wBox.appendChild(sec);
        });
      }

      // 4. Story Arcs
      const aBox = document.getElementById("pwa-codex-arcs");
      if (aBox) {
        aBox.innerHTML = "";
        (doc.story_arcs || []).filter((a) => Number(a.start_chapter || 1) <= maxCh).forEach((a) => {
          const card = document.createElement("div");
          card.className = "settings-card";
          const h = document.createElement("h3");
          h.textContent = nfc(`${a.title} (Ch.${a.start_chapter}–${a.end_chapter})`);
          const p = document.createElement("p");
          p.textContent = nfc(a.summary_30s || "");
          card.append(h, p);
          aBox.appendChild(card);
        });
      }
    },

    openPwaCharacterModal(c, visChars, allRels, maxCh) {
      const bd = document.getElementById("pwa-codex-modal-backdrop");
      const md = document.getElementById("pwa-codex-modal");
      const title = document.getElementById("pwa-modal-title");
      const body = document.getElementById("pwa-modal-body");
      if (!bd || !md || !body || !c) return;
      if (title) title.textContent = nfc(`🎭 ${c.name}`);
      body.innerHTML = "";
      const top = document.createElement("div");
      top.style.display = "flex"; top.style.gap = "12px"; top.style.flexWrap = "wrap";
      const im = document.createElement("img");
      im.className = "pwa-modal-portrait";
      im.alt = nfc(c.name);
      im.src = c.portrait_data_uri || monogramUri(c.name, c.gender);
      const info = document.createElement("div");
      info.style.flex = "1 1 200px";
      const r = document.createElement("div"); r.className = "muted";
      r.textContent = nfc(`${c.role || ""}${c.tier_label ? " · " + c.tier_label : ""} · ${c.faction || ""}`);
      const rm = document.createElement("div"); rm.style.margin = "4px 0"; rm.style.fontWeight = "700"; rm.style.color = "var(--accent)";
      rm.textContent = nfc(`⚔ ${c.realm || ""}`);
      const bio = document.createElement("p"); bio.style.margin = "6px 0"; bio.textContent = nfc(c.bio || "");
      info.append(r, rm, bio);
      top.append(im, info);
      body.appendChild(top);
      if (c.visual_look) {
        const vl = document.createElement("p"); vl.className = "muted"; vl.style.marginTop = "8px";
        vl.textContent = nfc(`🎨 Tạo hình Canon: ${c.visual_look}`);
        body.appendChild(vl);
      }
      const byId = new Map((visChars || []).map((x) => [x.id, x]));
      const rels = (allRels || []).filter((x) => Number(x.unlock_chapter || 1) <= maxCh && (x.source === c.id || x.target === c.id));
      if (rels.length) {
        const box = document.createElement("div"); box.style.marginTop = "10px";
        const h = document.createElement("strong"); h.textContent = "🕸 Quan hệ liên kết:";
        const row = document.createElement("div"); row.style.display = "flex"; row.style.gap = "6px"; row.style.flexWrap = "wrap"; row.style.marginTop = "6px";
        rels.forEach((rel) => {
          const o = byId.get(rel.source === c.id ? rel.target : rel.source);
          if (!o) return;
          const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-secondary btn-sm";
          b.textContent = nfc(`${o.name} · ${rel.label}`);
          b.addEventListener("click", () => this.openPwaCharacterModal(o, visChars, allRels, maxCh));
          row.appendChild(b);
        });
        box.append(h, row);
        body.appendChild(box);
      }
      bd.hidden = false;
      md.hidden = false;
    },

    recordPreferences() {
      this.progressDoc.preferences = {
        theme: document.documentElement.getAttribute("data-theme") || "dark",
        fontSize: this.fontSize,
        fontKey: this.fontKey || "literata",
        readAlign: this.readAlign || "left",
        updated_at: new Date().toISOString()
      };
      this.saveLocalProgress();
    },

    recordProgress(explicitSeekBack) {
      if (!this.activeChapterMeta) return;
      const audio = document.getElementById("pwa-audio");
      const bid = this.activeChapterMeta.book_id;
      const prevEntry = this.progressDoc.books[bid] || {};
      this.progressDoc.books[bid] = Object.assign({}, prevEntry, {
        book_id: bid,
        chapter_number: Number(this.activeChapterMeta.chapter.chapter_number),
        current_sec: Number((audio && audio.currentTime) || 0),
        duration_sec: Number((audio && audio.duration) || this.activeChapterMeta.chapter.duration_sec || 0),
        line_index: Math.max(0, this.activeLineIdx),
        device_name: this.cfg.deviceName,
        explicit_seek_back: Boolean(explicitSeekBack),
        updated_at: new Date().toISOString()
      });
      this.progressDoc.last_book_id = bid;
      this.progressDoc.updated_at = new Date().toISOString();
      this.saveLocalProgress();
    },

    renderOtherDeviceBanner(entry) {
      const ban = document.getElementById("pwa-checkpoint-banner");
      const txt = document.getElementById("pwa-checkpoint-text");
      if (!ban || !txt) return;
      const cp = entry && entry.previous_device_checkpoint;
      if (cp && cp.device_name && cp.device_name !== this.cfg.deviceName) {
        this._otherDeviceCheckpoint = cp;
        txt.textContent = `Mốc gần nhất từ ${cp.device_name}: Ch.${cp.chapter_number} tại ${fmtTime(cp.current_sec)}`;
        ban.hidden = false;
      } else {
        ban.hidden = true;
      }
    },

    async syncProgress(reason) {
      const st = document.getElementById("pwa-sync-status");
      try {
        // Optional zero-cost Apps Script Relay path
        if (this.cfg.relayUrl && this.cfg.relaySecret) {
          const r = await fetch(this.cfg.relayUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ secret: this.cfg.relaySecret, progress: this.progressDoc })
          });
          if (r.ok) {
            const res = await r.json();
            if (res.ok && res.progress) {
              this.progressDoc = mergeProgressDocs(this.progressDoc, res.progress);
              this.saveLocalProgress();
              if (st) st.textContent = `✓ Đã đồng bộ qua Apps Script Relay (${reason})`;
              return this.progressDoc;
            }
          }
        }
        // Standard Google Drive API v3 (sync/progress_latest.json)
        if (!this.accessToken) return this.progressDoc;
        const f = await this.findDriveFileByName("progress_latest.json");
        let remoteDoc = { schema: "aki.drive.progress.v1", books: {} };
        if (f && f.id) {
          const gr = await this.driveFetch(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`);
          if (gr.ok) remoteDoc = await gr.json();
        }
        const merged = mergeProgressDocs(this.progressDoc, remoteDoc);
        this.progressDoc = merged;
        this.saveLocalProgress();

        if (f && f.id) {
          await this.driveFetch(`/upload/drive/v3/files/${encodeURIComponent(f.id)}?uploadType=media`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(merged, null, 2)
          });
        } else {
          // Create progress_latest.json inside AKI_Reader_Cloud/sync/ if it doesn't exist yet
          const syncFolder = await this.findDriveFileByName("sync");
          const boundary = "aki_pwa_prog_boundary_v383";
          const meta = { name: "progress_latest.json", mimeType: "application/json" };
          if (syncFolder && syncFolder.id) meta.parents = [syncFolder.id];
          const body =
            `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
            JSON.stringify(meta) +
            `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
            JSON.stringify(merged, null, 2) +
            `\r\n--${boundary}--`;
          await this.driveFetch("/upload/drive/v3/files?uploadType=multipart&fields=id", {
            method: "POST",
            headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
            body
          });
        }
        if (this.activeChapterMeta) {
          this.renderOtherDeviceBanner(merged.books[this.activeChapterMeta.book_id]);
        }
        if (st) st.textContent = `✓ Đã đồng bộ 2 chiều (${reason}) · ${this.cfg.deviceName}`;
        return merged;
      } catch (e) {
        if (st) st.textContent = `Offline/Chờ mạng (${reason}): tiến độ đã lưu cục bộ.`;
        return this.progressDoc;
      }
    },

    async cacheAllChaptersOffline() {
      if (!this.libraryIndex || !this.libraryIndex.books) return;
      const cache = await caches.open(AKICHAP_CACHE);
      let saved = 0;
      for (const b of this.libraryIndex.books) {
        for (const ch of (b.chapters || [])) {
          const key = `./_offline/${b.book_id}/ch_${ch.chapter_number}.akichap`;
          const opfsHit = await window.AkiZipReader.openFromOpfs(key);
          if (opfsHit) { opfsHit.revokeAll(); continue; }
          if (await cache.match(key)) continue;
          try {
            const { unpacked } = await this.fetchAkiChapResponse(b, ch);
            if (unpacked) unpacked.revokeAll();
            saved++;
          } catch (_) {}
        }
      }
      this.toast(`✓ Đã tải thêm ${saved} chương vào CacheStorage Offline!`);
      await this.refreshOfflineList();
      await this.renderLibraryCards();
    },

    updateMediaSession(artworkUrl) {
      if (!("mediaSession" in navigator) || !this.activeUnpacked) return;
      const audio = document.getElementById("pwa-audio");
      try {
        const ch = this.activeUnpacked.chapter;
        const art = artworkUrl || (document.getElementById("pwa-listen-img")?.src || "");
        const meta = {
          title: nfc(`Ch.${ch.chapter_number} · ${ch.chapter_title || ""}`),
          artist: nfc(ch.book_title || "AKI Reader"),
          album: "AKI Cloud PWA V42.0 LIVE-SYNC"
        };
        if (art) meta.artwork = [{ src: art, sizes: "512x512", type: "image/webp" }];
        navigator.mediaSession.metadata = new MediaMetadata(meta);
        navigator.mediaSession.setActionHandler("play", () => audio && audio.play().catch(() => {}));
        navigator.mediaSession.setActionHandler("pause", () => audio && audio.pause());
        navigator.mediaSession.setActionHandler("seekbackward", () => { if (audio) { audio.currentTime = Math.max(0, audio.currentTime - 15); this.syncLineHighlight(audio.currentTime, true); } });
        navigator.mediaSession.setActionHandler("seekforward", () => { if (audio) { audio.currentTime = Math.min(audio.duration || 99999, audio.currentTime + 30); this.syncLineHighlight(audio.currentTime, true); } });
      } catch (_) {}
    }
  };

  window.AkiPWA = AkiPWA;
  window.AkiPwaMergeProgress = mergeProgressDocs;
  document.addEventListener("DOMContentLoaded", () => AkiPWA.start());
})();
