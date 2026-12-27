/* AKI Reader Cloud V43.0 TRUSTWORTHY COMPLETE PWA — Full-Book OPFS + Sync V3 Tombstones + iOS Pure Audio + Evidence Codex v2 + Custom Avatar */
(function () {
  "use strict";

  const AKICHAP_CACHE = "aki-akichap-offline-v1";
  const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
  const THEMES = ["dark", "sepia", "light", "amber"];
  const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
  const PWA_FONTS = {
    literata: '"Literata", "Noto Serif", serif',
    lora: '"Lora", "Noto Serif", serif',
    "noto-serif": '"Noto Serif", "Literata", serif',
    "be-vietnam-pro": '"Be Vietnam Pro", system-ui, sans-serif'
  };

  function isLocalDebugOrigin() {
    const h = (window.location && window.location.hostname) || "";
    return h === "127.0.0.1" || h === "localhost" || h === "::1";
  }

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
    if (/Linux/i.test(ua) && touch > 1) {
      return minSide >= 600 ? "Android-Tablet" : "Android-Phone";
    }
    if (touch > 1 && minSide >= 600 && !/Windows/i.test(ua)) return "Android-Tablet";
    return "PC-Browser";
  }

  // V43.0 Sync V3 LWW-Map CRDT merge:
  // 1) Retains deleted tombstones for 90 days (prevents resurrection across 2+ sync rounds)
  // 2) Removes arbitrary 100-item truncation cap
  function mergeLwwLists(localItems, remoteItems, nowMs) {
    const now = Number(nowMs || Date.now());
    const byId = new Map();
    [localItems || [], remoteItems || []].forEach((arr) => {
      arr.forEach((it) => {
        if (!it || !it.id) return;
        const prev = byId.get(it.id);
        const curTs = Date.parse(it.updated_at || it.deleted_at || it.created_at || "") || 0;
        const prevTs = prev ? (Date.parse(prev.updated_at || prev.deleted_at || prev.created_at || "") || 0) : -1;
        if (!prev || curTs > prevTs || (curTs === prevTs && Boolean(it.deleted) && !prev.deleted)) {
          byId.set(it.id, Object.assign({}, it));
        }
      });
    });
    return Array.from(byId.values())
      .filter((x) => {
        if (!x.deleted) return true;
        const delTs = Date.parse(x.deleted_at || x.updated_at || "") || now;
        return (now - delTs) <= TOMBSTONE_TTL_MS;
      })
      .sort((a, b) => (Date.parse(b.updated_at || b.deleted_at || b.created_at || "") || 0) - (Date.parse(a.updated_at || a.deleted_at || a.created_at || "") || 0));
  }

  function mergeLwwMap(localMap, remoteMap) {
    const out = {};
    const lm = (localMap && typeof localMap === "object") ? localMap : {};
    const rm = (remoteMap && typeof remoteMap === "object") ? remoteMap : {};
    const keys = new Set([...Object.keys(lm), ...Object.keys(rm)]);
    keys.forEach((k) => {
      const l = lm[k];
      const r = rm[k];
      if (!l) { out[k] = Object.assign({}, r); return; }
      if (!r) { out[k] = Object.assign({}, l); return; }
      const lTs = Date.parse(l.updated_at || "") || 0;
      const rTs = Date.parse(r.updated_at || "") || 0;
      out[k] = lTs >= rTs ? Object.assign({}, l) : Object.assign({}, r);
    });
    return out;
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
        const lRev = Number((l.story_cursor && l.story_cursor.rev) || l.rev || 0);
        const rRev = Number((r.story_cursor && r.story_cursor.rev) || r.rev || 0);
        const preferLocal = (lRev !== rRev && (lRev > 0 || rRev > 0)) ? (lRev > rRev) : (lTs >= rTs);
        const newer = preferLocal ? Object.assign({}, l) : Object.assign({}, r);
        const older = preferLocal ? r : l;
        if (Number(l.chapter_number) === Number(r.chapter_number) && !newer.explicit_seek_back) {
          newer.current_sec = Math.max(Number(l.current_sec || 0), Number(r.current_sec || 0));
        }
        // Preserve reading scroll position from whichever updated reading more recently
        const lReadTs = Date.parse(l.read_updated_at || l.updated_at || "") || 0;
        const rReadTs = Date.parse(r.read_updated_at || r.updated_at || "") || 0;
        if (rReadTs > lReadTs && r.read_chapter) {
          newer.read_chapter = r.read_chapter;
          newer.read_paragraph_idx = Number(r.read_paragraph_idx || 0);
          newer.read_scroll_pct = Number(r.read_scroll_pct || 0);
          newer.read_updated_at = r.read_updated_at || r.updated_at;
        } else if (l.read_chapter && !newer.read_chapter) {
          newer.read_chapter = l.read_chapter;
          newer.read_paragraph_idx = Number(l.read_paragraph_idx || 0);
          newer.read_scroll_pct = Number(l.read_scroll_pct || 0);
          newer.read_updated_at = l.read_updated_at || l.updated_at;
        }
        const bms = mergeLwwLists(l.bookmarks, r.bookmarks);
        if (bms.length) newer.bookmarks = bms;
        const anns = mergeLwwLists(l.annotations, r.annotations);
        if (anns.length) newer.annotations = anns;
        const fids = mergeLwwLists(l.fidelity_ratings, r.fidelity_ratings);
        if (fids.length) newer.fidelity_ratings = fids;
        const custAv = mergeLwwMap(l.custom_avatars, r.custom_avatars);
        if (Object.keys(custAv).length) newer.custom_avatars = custAv;

        if (older.device_name && older.device_name !== newer.device_name) {
          newer.previous_device_checkpoint = {
            device_name: older.device_name,
            chapter_number: Number(older.chapter_number || older.read_chapter || 0),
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
    const vr = mergeLwwMap(localDoc && localDoc.voice_ratings, remoteDoc && remoteDoc.voice_ratings);
    const devPrefs = mergeLwwMap(localDoc && localDoc.device_prefs, remoteDoc && remoteDoc.device_prefs);
    const devStats = mergeLwwMap(localDoc && localDoc.device_stats, remoteDoc && remoteDoc.device_stats);
    const tasteFb = mergeLwwLists(localDoc && localDoc.taste_feedback, remoteDoc && remoteDoc.taste_feedback, nowMs);
    const rev = Math.max(Number(localDoc && localDoc.revision || 0), Number(remoteDoc && remoteDoc.revision || 0)) + 1;
    return {
      schema: "aki.drive.progress.v3",
      revision: rev,
      updated_at: new Date().toISOString(),
      last_book_id: lastBook,
      preferences: prefs,
      device_prefs: devPrefs,
      device_stats: devStats,
      taste_feedback: tasteFb,
      voice_ratings: vr,
      books: outBooks
    };
  }

  function resolveCharacterMilestone(c, maxCh) {
    const ms = Array.isArray(c && c.milestones) ? c.milestones : [];
    if (!ms.length) return c;
    const unlocked = ms.filter((m) => Number(m.unlock_chapter || 1) <= maxCh);
    const cur = unlocked.length ? unlocked[unlocked.length - 1] : ms[0];
    return Object.assign({}, c, {
      role: cur.role || c.role,
      faction: cur.faction || c.faction,
      realm: cur.realm || c.realm,
      bio: cur.bio || c.bio,
      evidence_quote: cur.evidence_quote || c.evidence_quote || "",
      source_chapter: cur.source_chapter || cur.unlock_chapter || c.unlock_chapter || 1,
      confidence: cur.confidence || c.confidence || "confirmed",
      unlocked_milestones: unlocked
    });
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
    activeBookId: "",
    activeBookTitle: "",
    activeReadChapterNum: 0,
    activeChapterMeta: null,
    activeUnpacked: null,
    activeFullBookToc: null,
    activePanelIdx: 0,
    activeListenPanelIdx: -1,
    listenArtSync: true,
    displayTimings: [],
    activeLineIdx: -1,
    activeDisplayLineIdx: -1,
    manualScrollUntil: 0,
    fontSize: 19,
    fontKey: "literata",
    readAlign: "left",
    playbackRate: 1.0,
    resolveActivePanelIndex,
    autoNext: true,
    sleepUntilChapterEnd: false,
    sleepTimer: null,
    progressDoc: { schema: "aki.drive.progress.v3", revision: 0, books: {}, voice_ratings: {} },
    toastTimer: null,
    _lastListenSaveAt: 0,
    _selectedQuote: "",
    _selectedParaIdx: -1,
    _codexCenterId: "",
    _codexSpoilerOptIn: false,

    async start() {
      this.loadConfig();
      await this.loadPublicPwaConfig();
      this.applyTheme(localStorage.getItem("aki_pwa_theme") || "dark");
      this.registerSW();
      this.bindUI();
      this.loadLocalProgress();

      // Security V43.0: ONLY allow ?driveApiBase= and ?token= on localhost/127.0.0.1 debug origins!
      const sp = new URLSearchParams(window.location.search);
      if (isLocalDebugOrigin()) {
        if (sp.get("driveApiBase")) {
          this.cfg.apiBase = sp.get("driveApiBase").replace(/\/+$/, "");
          const el = document.getElementById("cfg-api-base");
          if (el) el.value = this.cfg.apiBase;
        }
        if (sp.get("token")) this.accessToken = sp.get("token");
      } else {
        // Production safety: force official Google Drive API origin
        this.cfg.apiBase = "https://www.googleapis.com";
        const el = document.getElementById("cfg-api-base");
        if (el) el.value = this.cfg.apiBase;
      }
      if (sp.get("device")) {
        this.cfg.deviceName = sp.get("device");
        const el = document.getElementById("cfg-device-name");
        if (el) el.value = this.cfg.deviceName;
      }

      // V44.5: Restore valid short-lived OAuth access token from tab sessionStorage so iPhone refresh doesn't drop Drive login!
      if (!this.accessToken) {
        try {
          const stTok = sessionStorage.getItem("aki_pwa_drive_token") || "";
          const stExp = Number(sessionStorage.getItem("aki_pwa_drive_exp") || 0);
          if (stTok && stExp > Date.now() + 30000) {
            this.accessToken = stTok;
          } else {
            sessionStorage.removeItem("aki_pwa_drive_token");
            sessionStorage.removeItem("aki_pwa_drive_exp");
          }
        } catch (_) {}
      }
      // Preload Google Identity Services script eagerly so iOS Chrome never blocks OAuth popup after async script load!
      if (navigator.onLine && !isLocalDebugOrigin() && this.cfg.clientId && (!window.google || !window.google.accounts)) {
        const gsi = document.createElement("script");
        gsi.src = "https://accounts.google.com/gsi/client";
        gsi.async = true;
        document.head.appendChild(gsi);
      }

      this.updateNetPill();
      await this.requestPersistentStorage();
      await this.refreshOfflineList();
      this.renderVoiceRatingHistory();
      await this.loadLibraryIndex();
      // V54.5 Anti-Rollback: do NOT push progress on startup before Cloudflare Broker mints token + remote pull completes!
      if (!window.AkiV545 && !window.AkiV54Auth) {
        await this.syncProgress("startup");
      } else if (this.hasValidDriveToken()) {
        await (window.AkiV545?.fastResumeSync?.("startup") || this.syncProgress("startup"));
      } else {
        const st = document.getElementById("pwa-sync-status");
        if (st && !st.textContent.trim()) st.textContent = "Đang xác thực phiên Drive 1 chạm…";
      }
      this.renderVoiceRatingHistory();
    },

    canonicalVoiceKeyFromLine(lt) {
      const rawV = nfc((lt && (lt.voice_id || lt.voice_name)) || "").trim();
      const spk = nfc((lt && lt.speaker) || "").trim();
      const low = (rawV + " " + spk).toLowerCase();
      if (!rawV && !spk) return { id: "piper:luong-ngoc-ngan", label: "Piper Ngọc Ngạn (Dẫn chuyện)" };
      if (low.includes("ngọc ngạn") || low.includes("ngoc ngan") || low.includes("ngocngan") || low.includes("người dẫn chuyện") || low.includes("narrator")) {
        return { id: "piper:luong-ngoc-ngan", label: "Piper Ngọc Ngạn (Dẫn chuyện)" };
      }
      const slug = (rawV || spk).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const id = rawV.includes(":") ? rawV : `voice:${slug || "unknown"}`;
      const label = spk && rawV && spk.toLowerCase() !== rawV.toLowerCase() ? `${spk} · ${rawV}` : (rawV || spk);
      return { id, label };
    },

    initLiveVoiceRatingUI() {
      this._vrManualLockUntil = 0;
      this._vrSelectedTags = new Set();
      this._vrIsTop = false;
      this._vrIsBad = false;
      const sel = document.getElementById("pwa-vr-target");
      const slider = document.getElementById("pwa-vr-slider");
      const scoreLbl = document.getElementById("pwa-vr-score-label");
      const btnTop = document.getElementById("btn-pwa-vr-top");
      const btnBad = document.getElementById("btn-pwa-vr-bad");
      const noteInp = document.getElementById("pwa-vr-note");

      slider?.addEventListener("input", () => {
        if (scoreLbl) scoreLbl.textContent = `${Number(slider.value).toFixed(1)} / 10`;
      });
      sel?.addEventListener("change", () => {
        this._vrManualLockUntil = Date.now() + 20000;
        this.loadVoiceRatingIntoForm(sel.value);
      });
      btnTop?.addEventListener("click", () => {
        this._vrIsTop = !this._vrIsTop;
        if (this._vrIsTop) this._vrIsBad = false;
        this.refreshVoiceRateButtonStates();
      });
      btnBad?.addEventListener("click", () => {
        this._vrIsBad = !this._vrIsBad;
        if (this._vrIsBad) this._vrIsTop = false;
        this.refreshVoiceRateButtonStates();
      });
      document.querySelectorAll("#pwa-vr-tags [data-vr-tag]").forEach((b) => {
        b.addEventListener("click", () => {
          const tg = b.getAttribute("data-vr-tag");
          if (!tg) return;
          if (this._vrSelectedTags.has(tg)) this._vrSelectedTags.delete(tg);
          else this._vrSelectedTags.add(tg);
          b.classList.toggle("is-active", this._vrSelectedTags.has(tg));
        });
      });
      document.getElementById("btn-pwa-vr-save")?.addEventListener("click", async () => {
        const vid = (sel && sel.value) || "piper:luong-ngoc-ngan";
        const vLabel = (sel && sel.selectedOptions && sel.selectedOptions[0]?.textContent) || vid;
        const score = Number(slider?.value || 8);
        const note = nfc((noteInp?.value || "").trim());
        const audio = document.getElementById("pwa-audio");
        if (!this.progressDoc.voice_ratings || typeof this.progressDoc.voice_ratings !== "object") {
          this.progressDoc.voice_ratings = {};
        }
        this.progressDoc.voice_ratings[vid] = {
          voice_id: vid,
          display_name: vLabel,
          score,
          is_top: Boolean(this._vrIsTop),
          is_hidden: Boolean(this._vrIsBad),
          tags: Array.from(this._vrSelectedTags),
          note,
          book_id: this.activeBookId || "",
          chapter_number: Number(this.activeReadChapterNum || 0),
          timestamp_sec: Math.round(Number(audio?.currentTime || 0)),
          device_name: this.cfg.deviceName,
          updated_at: new Date().toISOString()
        };
        this.saveLocalProgress();
        this.renderVoiceRatingHistory();
        await this.syncProgress("voice_rating");
        this.toast(`✓ Đã lưu đánh giá giọng "${vLabel}": ${score.toFixed(1)}/10 · Sync V3!`);
      });
    },

    refreshVoiceRateButtonStates() {
      const btnTop = document.getElementById("btn-pwa-vr-top");
      const btnBad = document.getElementById("btn-pwa-vr-bad");
      if (btnTop) {
        btnTop.textContent = this._vrIsTop ? "★ Top" : "☆ Top";
        btnTop.classList.toggle("is-active", this._vrIsTop);
      }
      if (btnBad) {
        btnBad.textContent = this._vrIsBad ? "🚫 Đã báo lỗi" : "🚫 Lỗi";
        btnBad.classList.toggle("is-active", this._vrIsBad);
      }
    },

    populateChapterVoiceRateChoices(ch) {
      const sel = document.getElementById("pwa-vr-target");
      if (!sel) return;
      const seen = new Map();
      seen.set("piper:luong-ngoc-ngan", "Piper Ngọc Ngạn (Dẫn chuyện)");
      const lines = Array.isArray(ch && ch.line_timings) ? ch.line_timings : [];
      lines.forEach((lt) => {
        const info = this.canonicalVoiceKeyFromLine(lt);
        if (!seen.has(info.id)) seen.set(info.id, info.label);
      });
      const prev = sel.value;
      sel.innerHTML = "";
      seen.forEach((lbl, id) => {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = lbl;
        sel.appendChild(opt);
      });
      if (prev && seen.has(prev)) sel.value = prev;
      this.loadVoiceRatingIntoForm(sel.value);
      this.renderVoiceRatingHistory();
    },

    syncActiveVoiceToRatingCard(lt) {
      if (Date.now() < (this._vrManualLockUntil || 0)) return;
      const sel = document.getElementById("pwa-vr-target");
      if (!sel || !lt) return;
      const info = this.canonicalVoiceKeyFromLine(lt);
      if (!Array.from(sel.options).some((o) => o.value === info.id)) {
        const opt = document.createElement("option");
        opt.value = info.id; opt.textContent = info.label;
        sel.appendChild(opt);
      }
      if (sel.value !== info.id) {
        sel.value = info.id;
        this.loadVoiceRatingIntoForm(info.id);
      }
    },

    loadVoiceRatingIntoForm(vid) {
      const saved = (this.progressDoc.voice_ratings && this.progressDoc.voice_ratings[vid]) || null;
      const slider = document.getElementById("pwa-vr-slider");
      const scoreLbl = document.getElementById("pwa-vr-score-label");
      const noteInp = document.getElementById("pwa-vr-note");
      const sc = saved && saved.score ? Number(saved.score) : 8.0;
      if (slider) slider.value = String(sc);
      if (scoreLbl) scoreLbl.textContent = `${sc.toFixed(1)} / 10`;
      if (noteInp) noteInp.value = (saved && saved.note) || "";
      this._vrIsTop = Boolean(saved && saved.is_top);
      this._vrIsBad = Boolean(saved && saved.is_hidden);
      this._vrSelectedTags = new Set(Array.isArray(saved && saved.tags) ? saved.tags : []);
      document.querySelectorAll("#pwa-vr-tags [data-vr-tag]").forEach((b) => {
        b.classList.toggle("is-active", this._vrSelectedTags.has(b.getAttribute("data-vr-tag")));
      });
      this.refreshVoiceRateButtonStates();
    },

    renderVoiceRatingHistory() {
      const box = document.getElementById("pwa-vr-history");
      if (!box) return;
      const map = (this.progressDoc && this.progressDoc.voice_ratings) || {};
      const entries = Object.values(map).filter((x) => x && x.voice_id).sort((a, b) => (Date.parse(b.updated_at || "") || 0) - (Date.parse(a.updated_at || "") || 0));
      box.innerHTML = "";
      if (!entries.length) return;
      entries.slice(0, 8).forEach((vr) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pwa-vr-chip" + (vr.is_top ? " is-top" : "") + (vr.is_hidden ? " is-bad" : "");
        const mark = vr.is_top ? "★ " : (vr.is_hidden ? "🚫 " : "");
        b.textContent = `${mark}${nfc(vr.display_name || vr.voice_id)} · ${Number(vr.score || 0).toFixed(1)}/10`;
        b.addEventListener("click", () => {
          const sel = document.getElementById("pwa-vr-target");
          if (sel) {
            if (!Array.from(sel.options).some((o) => o.value === vr.voice_id)) {
              const opt = document.createElement("option");
              opt.value = vr.voice_id; opt.textContent = nfc(vr.display_name || vr.voice_id);
              sel.appendChild(opt);
            }
            sel.value = vr.voice_id;
          }
          this._vrManualLockUntil = Date.now() + 20000;
          this.loadVoiceRatingIntoForm(vr.voice_id);
        });
        box.appendChild(b);
      });
    },

    updateNetPill(overrideText, warn) {
      const pill = document.getElementById("pwa-net-pill");
      if (!pill) return;
      if (overrideText) {
        pill.textContent = overrideText;
        pill.classList.toggle("is-warn", Boolean(warn));
        return;
      }
      if (!navigator.onLine) {
        pill.textContent = "✈ Offline (OPFS)";
        pill.classList.remove("is-warn");
      } else if (this.accessToken) {
        pill.textContent = "☁ Drive Online";
        pill.classList.remove("is-warn");
      } else {
        pill.textContent = "🔒 Chưa kết nối Drive";
        pill.classList.add("is-warn");
      }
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
          document.title = `${pub.app_name} Cloud · ${pub.version || "V54.0"}`;
        }
        const sub = document.getElementById("pwa-hero-sub");
        if (sub && this.cfg.clientId) {
          sub.textContent = `Đã cấu hình sẵn Google Drive (${this.cfg.deviceName}) · Đọc toàn bộ sách chữ (.akibook), Media (.akichap) & Gói bỏ túi 6 chương (~100p · .akisession).`;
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
        if (!saved.deviceNameCustom && (this.cfg.deviceName === "PC-Browser" || !this.cfg.deviceName) && detected !== "PC-Browser") {
          this.cfg.deviceName = detected;
        }
      } catch (_) {}
      if (!isLocalDebugOrigin()) this.cfg.apiBase = "https://www.googleapis.com";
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
      this.cfg.apiBase = isLocalDebugOrigin()
        ? (document.getElementById("cfg-api-base").value || "https://www.googleapis.com").trim().replace(/\/+$/, "")
        : "https://www.googleapis.com";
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
    saveProgressLocal() {
      return this.saveLocalProgress();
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
      this.toastTimer = window.setTimeout(() => { el.hidden = true; }, 3200);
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
      // V54.0D [M10]: Close Mobile More sheet & highlight More tab when secondary tabs are active
      const moreSheet = document.getElementById("pwa-mob-more-sheet");
      const moreBg = document.getElementById("pwa-mob-more-backdrop");
      const moreBtn = document.getElementById("btn-pwa-mob-more");
      if (moreSheet) moreSheet.hidden = true;
      if (moreBg) moreBg.hidden = true;
      if (moreBtn) {
        moreBtn.setAttribute("aria-expanded", "false");
        moreBtn.classList.toggle("is-active", tab === "audition" || tab === "remote" || tab === "cloud");
      }
      if (tab === "cloud") this.refreshOfflineList();
      if (tab === "codex") this.loadPwaCodex();
      if (tab === "audition") this.loadVoiceAuditionArena();
      if (tab === "read" && !this.activeReadChapterNum && this.activeBookId) {
        const saved = this.progressDoc.books && this.progressDoc.books[this.activeBookId];
        const ch = (saved && (saved.read_chapter || saved.chapter_number)) || 1;
        this.openReadChapter(this.getActiveBookId(), ch).catch(() => {});
      }
      if ((tab === "listen" || tab === "cinema") && !this.activeUnpacked && !this._autoResumingMedia) {
        this.autoLoadLastOfflineMediaChapter(tab).catch(() => {});
      }
    },

    async autoLoadLastOfflineMediaChapter(targetTab) {
      if (this._autoResumingMedia || this.activeUnpacked) return;
      if (!this.libraryIndex || !Array.isArray(this.libraryIndex.books)) return;
      this._autoResumingMedia = true;
      try {
        const bid = this.getActiveBookId();
        const book = this.libraryIndex.books.find((b) => b.book_id === bid) || this.libraryIndex.books[0];
        if (!book || !Array.isArray(book.chapters) || !book.chapters.length) return;
        const saved = this.progressDoc && this.progressDoc.books && this.progressDoc.books[book.book_id];
        const savedChNum = saved ? Number(saved.chapter_number || 0) : 0;
        // Prefer saved listening chapter if cached offline in OPFS, else first OPFS-cached chapter of this book
        const ordered = [];
        if (savedChNum) {
          const hit = book.chapters.find((c) => Number(c.chapter_number) === savedChNum);
          if (hit) ordered.push(hit);
        }
        for (const c of book.chapters) {
          if (!ordered.includes(c)) ordered.push(c);
        }
        for (const ch of ordered) {
          const key = `./_offline/${book.book_id}/ch_${ch.chapter_number}.akichap`;
          const hit = await window.AkiZipReader.openFromOpfs(key, "");
          if (hit) {
            hit.revokeAll();
            await this.openAkiChap(book, ch, targetTab);
            return;
          }
        }
      } finally {
        this._autoResumingMedia = false;
      }
    },

    getOpfsProtectedKeys(book, ch) {
      const keys = [];
      if (this._lastCacheKey) keys.push(this._lastCacheKey);
      if (book && ch) {
        const curNum = Number(ch.chapter_number || 0);
        keys.push(`./_offline/${book.book_id}/ch_${curNum}.akichap`);
        const chs = Array.isArray(book.chapters) ? book.chapters.slice().sort((a, b) => Number(a.chapter_number) - Number(b.chapter_number)) : [];
        const idx = chs.findIndex((x) => Number(x.chapter_number) === curNum);
        if (idx >= 0) {
          for (let k = 1; k <= 5 && idx + k < chs.length; k++) {
            keys.push(`./_offline/${book.book_id}/ch_${chs[idx + k].chapter_number}.akichap`);
          }
        }
      }
      return keys;
    },

    getActiveBookId() {
      if (this.activeBookId) return this.activeBookId;
      if (this.activeChapterMeta && this.activeChapterMeta.book_id) return this.activeChapterMeta.book_id;
      const b0 = this.libraryIndex && this.libraryIndex.books && this.libraryIndex.books[0];
      return (b0 && b0.book_id) || "21b54b0dc81a8978c29454a4078bd8b8ee6a02b18776d68228f3736d121d8c68";
    },

    bindUI() {
      document.querySelectorAll("[data-tab]").forEach((b) => {
        b.addEventListener("click", () => this.switchTab(b.getAttribute("data-tab")));
      });
      document.getElementById("btn-open-audition-arena")?.addEventListener("click", () => this.switchTab("audition"));
      document.getElementById("btn-pwa-open-audition-from-listen")?.addEventListener("click", () => this.switchTab("audition"));
      document.getElementById("btn-pwa-audition-reload")?.addEventListener("click", () => this.loadVoiceAuditionArena(true));
      ["pwa-aud-search", "pwa-aud-source", "pwa-aud-tier", "pwa-aud-gender", "pwa-aud-accent", "pwa-aud-sort"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(id === "pwa-aud-search" ? "input" : "change", () => {
          this._audPageLimit = 60;
          this.renderVoiceAuditionArena();
        });
      });
      document.querySelectorAll("[data-aud-status]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._audStatusFilter = btn.getAttribute("data-aud-status") || "unrated";
          this._audPageLimit = 60;
          document.querySelectorAll("[data-aud-status]").forEach((b) => {
            const on = b === btn;
            b.classList.toggle("is-active", on);
            b.classList.toggle("btn-primary", on);
            b.classList.toggle("btn-secondary", !on && b.getAttribute("data-aud-status") === "rated");
            b.classList.toggle("btn-ghost", !on && b.getAttribute("data-aud-status") !== "rated");
          });
          this.renderVoiceAuditionArena();
        });
      });
      document.getElementById("btn-opfs-prune-old")?.addEventListener("click", () => this.pruneCompletedOpfsChapters(3));
      // V54.0E: Mobile collapsible Read & Cinema toolbars
      document.getElementById("btn-pwa-read-tools-toggle")?.addEventListener("click", (ev) => {
        const bar = document.getElementById("pwa-reader-toolbar");
        if (!bar) return;
        const on = bar.classList.toggle("is-tools-open");
        ev.currentTarget.setAttribute("aria-expanded", on ? "true" : "false");
        ev.currentTarget.classList.toggle("is-active", on);
      });
      document.getElementById("btn-pwa-to-listen-quick")?.addEventListener("click", () => this.switchTab("listen"));
      document.getElementById("btn-pwa-to-cinema-quick")?.addEventListener("click", () => this.switchTab("cinema"));
      document.getElementById("btn-pwa-cinema-tools-toggle")?.addEventListener("click", (ev) => {
        const bar = document.getElementById("pwa-cinema-bar");
        if (!bar) return;
        const on = bar.classList.toggle("is-tools-open");
        ev.currentTarget.setAttribute("aria-expanded", on ? "true" : "false");
        ev.currentTarget.classList.toggle("is-active", on);
      });
      // V54.0D [M10]: Mobile More Sheet (Giọng / Điều khiển PC / Drive / Gói bỏ túi)
      const toggleMobMore = (open) => {
        const sh = document.getElementById("pwa-mob-more-sheet");
        const bg = document.getElementById("pwa-mob-more-backdrop");
        const bt = document.getElementById("btn-pwa-mob-more");
        const next = typeof open === "boolean" ? open : Boolean(sh && sh.hidden);
        if (sh) sh.hidden = !next;
        if (bg) bg.hidden = !next;
        if (bt) bt.setAttribute("aria-expanded", next ? "true" : "false");
      };
      document.getElementById("btn-pwa-mob-more")?.addEventListener("click", () => toggleMobMore());
      document.getElementById("btn-pwa-mob-more-close")?.addEventListener("click", () => toggleMobMore(false));
      document.getElementById("pwa-mob-more-backdrop")?.addEventListener("click", () => toggleMobMore(false));
      document.getElementById("btn-mob-more-pocket")?.addEventListener("click", () => {
        toggleMobMore(false);
        this.switchTab("listen");
        window.setTimeout(() => document.getElementById("btn-pwa-pocket-session")?.click(), 80);
      });
      // V54.0D [M12]: OPFS LRU Budget Selector
      const budgetSel = document.getElementById("cfg-opfs-budget-mb");
      if (budgetSel && window.AkiZipReader && typeof window.AkiZipReader.getOpfsBudgetMb === "function") {
        budgetSel.value = String(window.AkiZipReader.getOpfsBudgetMb());
        budgetSel.addEventListener("change", async () => {
          const mb = window.AkiZipReader.setOpfsBudgetMb(Number(budgetSel.value || 1500));
          const ev = await window.AkiZipReader.enforceOpfsLruBudget({ protectedKeys: this.getOpfsProtectedKeys(null, null) });
          this.toast(`🛡 Đã đặt hạn mức OPFS LRU: ${mb} MB` + (ev.evicted ? ` (tự dọn ${ev.evicted} chương cũ)` : ""));
          await this.refreshOfflineList();
        });
      }
      document.getElementById("btn-pwa-toc-jump")?.addEventListener("click", async () => {
        const n = parseInt(document.getElementById("pwa-toc-jump-num")?.value || "0", 10);
        if (n > 0) {
          document.getElementById("pwa-read-drawer-backdrop").hidden = true;
          document.getElementById("pwa-read-drawer").hidden = true;
          await this.openReadChapter(this.getActiveBookId(), n);
        }
      });
      document.getElementById("pwa-toc-jump-num")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") document.getElementById("btn-pwa-toc-jump")?.click();
      });
      document.getElementById("btn-pwa-toc-active")?.addEventListener("click", () => {
        const list = document.getElementById("pwa-drawer-toc-list");
        const act = list && list.querySelector(".pwa-toc-item.is-active");
        if (act) {
          const det = act.closest("details");
          if (det) det.open = true;
          act.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
      document.getElementById("pwa-net-pill")?.addEventListener("click", () => {
        if (!this.accessToken) this.connectGoogleDrive();
      });
      window.addEventListener("online", () => this.updateNetPill());
      window.addEventListener("offline", () => this.updateNetPill("✈ Offline (OPFS)", false));

      document.getElementById("btn-pwa-theme").addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-theme") || "dark";
        this.applyTheme(THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length]);
        this.recordPreferences();
      });

      // V43.0: Persist fontSize, fontKey, readAlign, playbackRate
      const savedFs = Number(localStorage.getItem("aki_pwa_font_size") || 19);
      this.fontSize = Math.max(15, Math.min(28, Number.isFinite(savedFs) ? savedFs : 19));
      document.documentElement.style.setProperty("--font-size", this.fontSize + "px");

      document.getElementById("btn-pwa-font-dec").addEventListener("click", () => {
        this.fontSize = Math.max(15, this.fontSize - 1);
        document.documentElement.style.setProperty("--font-size", this.fontSize + "px");
        localStorage.setItem("aki_pwa_font_size", String(this.fontSize));
        this.recordPreferences();
      });
      document.getElementById("btn-pwa-font-inc").addEventListener("click", () => {
        this.fontSize = Math.min(28, this.fontSize + 1);
        document.documentElement.style.setProperty("--font-size", this.fontSize + "px");
        localStorage.setItem("aki_pwa_font_size", String(this.fontSize));
        this.recordPreferences();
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
        this.readAlign = al === "justify" ? "justify" : "left";
        document.documentElement.style.setProperty("--read-align", this.readAlign);
        const ab = document.getElementById("btn-pwa-align");
        if (ab) ab.textContent = this.readAlign === "justify" ? "≡ Đều" : "≡ Trái";
        localStorage.setItem("aki_pwa_align", this.readAlign);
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

      // V43.0 Read Navigation: Prev / TOC / Next + Highlights Drawer + Export .md
      const openReadDrawer = (pane) => {
        document.getElementById("pwa-read-drawer-backdrop").hidden = false;
        document.getElementById("pwa-read-drawer").hidden = false;
        this.switchReadDrawerTab(pane || "toc");
      };
      const closeReadDrawer = () => {
        document.getElementById("pwa-read-drawer-backdrop").hidden = true;
        document.getElementById("pwa-read-drawer").hidden = true;
      };
      document.getElementById("btn-pwa-read-toc")?.addEventListener("click", () => openReadDrawer("toc"));
      document.getElementById("btn-pwa-read-toc-bottom")?.addEventListener("click", () => openReadDrawer("toc"));
      document.getElementById("btn-pwa-highlights-open")?.addEventListener("click", () => openReadDrawer("highlights"));
      document.getElementById("btn-pwa-drawer-close")?.addEventListener("click", closeReadDrawer);
      document.getElementById("pwa-read-drawer-backdrop")?.addEventListener("click", closeReadDrawer);
      document.querySelectorAll("[data-pwa-drawer-tab]").forEach((b) => {
        b.addEventListener("click", () => this.switchReadDrawerTab(b.getAttribute("data-pwa-drawer-tab")));
      });
      document.getElementById("pwa-toc-filter")?.addEventListener("input", () => this.renderReadDrawerToc());
      document.getElementById("btn-pwa-export-md")?.addEventListener("click", () => this.exportBookmarksHighlightsMd());
      document.getElementById("btn-pwa-read-prev")?.addEventListener("click", () => this.stepReadChapter(-1));
      document.getElementById("btn-pwa-read-next")?.addEventListener("click", () => this.stepReadChapter(1));
      document.getElementById("btn-download-fullbook")?.addEventListener("click", () => this.downloadFullBookText());

      // V43.0 Touch-friendly Selection Popover (selectionchange + mouseup + touchend)
      this.initPwaSelectionPopover();

      // V41.0 -> V43.0: 1-Tap Visual-Story Fidelity Rating inside PWA Cinema (Sync V3)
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
          cur.fidelity_ratings = rest;
          cur.updated_at = new Date().toISOString();
          this.progressDoc.books[bid] = cur;
          this.saveLocalProgress();
          document.querySelectorAll("[data-pwa-fidelity]").forEach((b) => b.classList.toggle("is-active", b === btn));
          await this.syncProgress("fidelity");
          this.toast(`✓ Đã đánh giá Ch.${chNum} #${pIdx} (${verdict}) · Sync V3!`);
        });
      });

      // V54.0D [M10]: Unified 0-100đ Voice Rating (replaces legacy 1-10 card, auto-locks active speaker + replay)
      this.initLiveVoiceRatingUI();
      const openUnifiedVoiceRate = () => {
        if (window.AkiV54VoiceRating && typeof window.AkiV54VoiceRating.openForActiveLine === "function") {
          window.AkiV54VoiceRating.openForActiveLine();
        } else {
          document.getElementById("v50-pwa-open-btn")?.click();
        }
      };
      document.getElementById("btn-pwa-open-v54-rate")?.addEventListener("click", openUnifiedVoiceRate);
      document.getElementById("btn-pwa-cinema-rate-voice")?.addEventListener("click", openUnifiedVoiceRate);

      // Story Codex sub-tabs, search, spoiler opt-in, center selector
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
      document.getElementById("pwa-codex-spoiler-optin")?.addEventListener("change", (ev) => {
        this._codexSpoilerOptIn = Boolean(ev.target.checked);
        this.renderPwaCodex();
        if (this._codexSpoilerOptIn) this.toast("⚠ Đang mở toàn bộ Bách khoa (có thể chứa spoiler chương sau).");
      });
      document.getElementById("pwa-codex-center-select")?.addEventListener("change", (ev) => {
        this._codexCenterId = ev.target.value || "";
        this.renderPwaCodex();
      });

      // Custom Avatar 1:1 Crop in PWA Codex
      const avInp = document.getElementById("input-pwa-custom-avatar");
      avInp?.addEventListener("change", async () => {
        const f = avInp.files && avInp.files[0];
        const charId = this._activeModalCharId;
        avInp.value = "";
        if (!f || !charId) return;
        try {
          const dataUri = await this.cropImageToSquareDataUri(f, 512);
          const bid = this.getActiveBookId();
          const cur = this.progressDoc.books[bid] || { book_id: bid };
          cur.custom_avatars = Object.assign({}, cur.custom_avatars || {}, {
            [charId]: { data_uri: dataUri, updated_at: new Date().toISOString(), device_name: this.cfg.deviceName }
          });
          cur.updated_at = new Date().toISOString();
          this.progressDoc.books[bid] = cur;
          this.saveLocalProgress();
          this.renderPwaCodex();
          const cObj = (this._codexBundle && this._codexBundle.characters || []).find((x) => x.id === charId);
          if (cObj) {
            const maxCh = this.getCodexMaxChapter(bid);
            const vis = (this._codexBundle.characters || []).filter((x) => Number(x.unlock_chapter || 1) <= maxCh).map((x) => resolveCharacterMilestone(x, maxCh));
            this.openPwaCharacterModal(resolveCharacterMilestone(cObj, maxCh), vis, this._codexBundle.relationships || [], maxCh);
          }
          this.syncProgress("custom_avatar").catch(() => {});
          this.toast("✓ Đã cắt khung 1:1 & lưu Avatar tùy chỉnh (đồng bộ Sync V3)!");
        } catch (e) {
          this.toast("Lỗi xử lý ảnh đại diện: " + e.message);
        }
      });

      document.getElementById("btn-pwa-zen")?.addEventListener("click", (ev) => {
        const on = document.body.classList.toggle("pwa-zen");
        ev.currentTarget.classList.toggle("is-active", on);
      });
      // V44.0 Hands-Free Auto-Scroll in PWA Read Mode
      const btnAutoScroll = document.getElementById("btn-pwa-autoscroll");
      btnAutoScroll?.addEventListener("click", () => {
        this._autoScrollOn = !this._autoScrollOn;
        btnAutoScroll.classList.toggle("is-active", this._autoScrollOn);
        btnAutoScroll.textContent = this._autoScrollOn ? "⏸ Dừng cuộn" : "📜 Tự cuộn";
        if (this._autoScrollOn) {
          const tick = () => {
            if (!this._autoScrollOn) return;
            window.scrollBy(0, 1.0);
            this._autoScrollRaf = window.requestAnimationFrame(tick);
          };
          this._autoScrollRaf = window.requestAnimationFrame(tick);
        } else {
          window.cancelAnimationFrame(this._autoScrollRaf);
        }
      });
      // V44.0 Codex Timeline Slider
      const pChInp = document.getElementById("pwa-codex-ch-input");
      const pChRng = document.getElementById("pwa-codex-ch-range");
      const applyPwaCodexSlider = (v) => {
        this._codexCustomMaxCh = Math.max(1, Number(v) || 1);
        if (pChInp) pChInp.value = String(this._codexCustomMaxCh);
        if (pChRng) pChRng.value = String(Math.min(Number(pChRng.max || this._codexCustomMaxCh), this._codexCustomMaxCh));
        this.renderPwaCodex();
      };
      pChRng?.addEventListener("input", () => { if (pChInp) pChInp.value = pChRng.value; });
      pChRng?.addEventListener("change", () => applyPwaCodexSlider(pChRng.value));
      pChInp?.addEventListener("change", () => applyPwaCodexSlider(pChInp.value));
      document.getElementById("btn-pwa-bookmark")?.addEventListener("click", async () => {
        const bid = this.getActiveBookId();
        const chNum = Number(this.activeReadChapterNum || (this.activeChapterMeta && this.activeChapterMeta.chapter.chapter_number) || 0);
        if (!chNum) { this.toast("Hãy mở một chương trước."); return; }
        const cur = this.progressDoc.books[bid] || { book_id: bid, chapter_number: chNum };
        const bms = Array.isArray(cur.bookmarks) ? cur.bookmarks.slice() : [];
        const pct = this.computeReadScrollPct();
        const nowIso = new Date().toISOString();
        bms.unshift({ id: "bm_" + Date.now(), chapter_number: chNum, scroll_pct: pct, label: `Ch.${chNum} · ${Math.round(pct)}% (${this.cfg.deviceName})`, created_at: nowIso, updated_at: nowIso });
        cur.bookmarks = bms;
        cur.updated_at = nowIso;
        this.progressDoc.books[bid] = cur;
        this.saveLocalProgress();
        this.renderReadDrawerHighlights();
        await this.syncProgress("bookmark");
        this.toast(`✓ Đã lưu dấu Ch.${chNum} (xem tại nút 🖍 Dấu & Ghi chú).`);
      });

      document.getElementById("btn-cache-health")?.addEventListener("click", () => this.runCacheHealthCheck());
      this.initPwaWebAudioDSP();

      // Debounced Read Scroll + Paragraph Progress Persistence
      let scrollSaveTimer = null;
      window.addEventListener("scroll", () => {
        const bar = document.getElementById("pwa-read-progress");
        const readView = document.getElementById("pwa-view-read");
        if (!bar || !readView || readView.hidden) return;
        const pct = this.computeReadScrollPct();
        bar.style.width = pct.toFixed(1) + "%";
        window.clearTimeout(scrollSaveTimer);
        scrollSaveTimer = window.setTimeout(() => {
          this.recordReadProgress(pct);
        }, 700);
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

      // Touch swipe left/right in Cinema mode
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
          const unpacked = await window.AkiZipReader.unpackAkiChapStream(f, localKey, "");
          this.activeUnpacked = unpacked;
          const ch = unpacked.chapter;
          this._lastCacheKey = `./_offline/${ch.book_id || "local"}/ch_${ch.chapter_number || 1}.akichap`;
          this.activeBookId = ch.book_id || "local";
          this.activeBookTitle = ch.book_title || f.name;
          this.activeChapterMeta = { book_id: this.activeBookId, book_title: this.activeBookTitle, chapter: ch };
          this.renderUnpackedChapter(unpacked);
          this.switchTab("listen");
          this.toast(`✓ Đã mở tệp cục bộ ${f.name} (${unpacked.storageMode})!`);
        } catch (e) {
          this.toast("Lỗi mở .akichap cục bộ: " + e.message);
        } finally {
          localInp.value = "";
        }
      });

      document.getElementById("btn-save-cfg").addEventListener("click", () => this.saveConfig());
      document.getElementById("btn-sync-progress-now").addEventListener("click", () => this.syncProgress("manual"));
      document.getElementById("btn-save-offline").addEventListener("click", () => this.saveActiveChapterOffline());
      document.getElementById("btn-pwa-prev-panel").addEventListener("click", () => this.showPanel(this.activePanelIdx - 1));
      document.getElementById("btn-pwa-next-panel").addEventListener("click", () => this.showPanel(this.activePanelIdx + 1));

      // Audio controls + PlaybackRate persistence + 10s periodic save
      const audio = document.getElementById("pwa-audio");
      const seek = document.getElementById("pwa-seek");
      const btnPlay = document.getElementById("btn-pwa-play");
      const btnCinemaPlay = document.getElementById("btn-pwa-cinema-play");
      const speedSel = document.getElementById("pwa-speed");
      const savedRate = Number(localStorage.getItem("aki_pwa_rate") || 1.0);
      this.playbackRate = (savedRate >= 0.7 && savedRate <= 2.0) ? savedRate : 1.0;
      if (speedSel) speedSel.value = String(this.playbackRate);
      if (audio) audio.playbackRate = this.playbackRate;

      const togglePlay = async () => {
        if (!audio.src) { this.toast("Hãy mở một chương trước khi phát."); return; }
        if (audio.paused) {
          audio.playbackRate = this.playbackRate;
          await audio.play().catch(() => {});
        } else {
          audio.pause();
        }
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
      speedSel?.addEventListener("change", (e) => {
        this.playbackRate = Number(e.target.value) || 1.0;
        audio.playbackRate = this.playbackRate;
        localStorage.setItem("aki_pwa_rate", String(this.playbackRate));
        this.recordPreferences();
      });
      document.getElementById("pwa-sleep").addEventListener("change", (e) => {
        if (window.AkiV54Player && typeof window.AkiV54Player.setSleepMode === "function") {
          window.AkiV54Player.setSleepMode(e.target.value);
          return;
        }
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
        audio.playbackRate = this.playbackRate;
        btnPlay.textContent = "⏸";
        if (btnCinemaPlay) btnCinemaPlay.textContent = "⏸ Dừng";
        if (!document.hidden) this.updateMediaSession();
        this.startPwaWordLoop(audio);
      });
      audio.addEventListener("playing", () => {
        this.registerMediaSessionHandlersOnly();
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
        if (this.autoNext) await this.stepMediaChapter(1, true);
      });
      audio.addEventListener("loadedmetadata", () => {
        audio.playbackRate = this.playbackRate;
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
          if (this.autoNext && dur - cur <= 25 && dur - cur > 1.5) {
            this.maybePreloadNextChapter();
          }
        }
        // V43.0: Periodic 10s autosave so iOS background kills lose <= 10s!
        if (!audio.paused && Date.now() - this._lastListenSaveAt >= 10000) {
          this._lastListenSaveAt = Date.now();
          this.recordProgress(false);
        }
        this.syncLineHighlight(cur, false);
      });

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
            audioEl.currentTime = Math.max(0, Number(cp.current_sec || 0) - 3);
            this.switchTab("listen");
            this.toast(`Đã quay lại Ch.${cp.chapter_number} (${fmtTime(audioEl.currentTime)}) từ ${cp.device_name}`);
          };
          if (audioEl.readyState >= 1) applySeek();
          else audioEl.addEventListener("loadedmetadata", applySeek, { once: true });
        }
      });
    },

    computeReadScrollPct() {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      if (h <= 0) return 0;
      return Math.max(0, Math.min(100, (window.scrollY / h) * 100));
    },

    findFirstVisibleParagraphIdx() {
      const body = document.getElementById("pwa-read-body");
      if (!body) return 0;
      const ps = body.querySelectorAll("p[data-pidx]");
      for (let i = 0; i < ps.length; i++) {
        const r = ps[i].getBoundingClientRect();
        if (r.bottom > 64) return Number(ps[i].dataset.pidx || 0);
      }
      return 0;
    },

    recordReadProgress(pct) {
      const bid = this.getActiveBookId();
      const chNum = Number(this.activeReadChapterNum || 0);
      if (!bid || !chNum) return;
      const prev = this.progressDoc.books[bid] || { book_id: bid };
      const nowIso = new Date().toISOString();
      this.progressDoc.books[bid] = Object.assign({}, prev, {
        book_id: bid,
        chapter_number: Math.max(Number(prev.chapter_number || 0), chNum),
        read_chapter: chNum,
        read_paragraph_idx: this.findFirstVisibleParagraphIdx(),
        read_scroll_pct: Math.round(Number(pct || 0) * 10) / 10,
        read_updated_at: nowIso,
        device_name: this.cfg.deviceName,
        updated_at: nowIso
      });
      this.progressDoc.last_book_id = bid;
      this.progressDoc.updated_at = nowIso;
      this.saveLocalProgress();
    },

    initPwaSelectionPopover() {
      const pop = document.getElementById("pwa-sel-pop");
      const resBox = document.getElementById("pwa-sel-dict-out");
      const body = document.getElementById("pwa-read-body");
      if (!pop || !body) return;
      const hidePop = () => { pop.hidden = true; if (resBox) resBox.hidden = true; };
      document.getElementById("btn-pwa-sel-close")?.addEventListener("click", hidePop);

      const showSel = () => {
        const sel = window.getSelection && window.getSelection();
        const txt = (sel && sel.toString() || "").trim();
        if (txt.length < 2 || txt.length > 260) { hidePop(); return; }
        const node = sel.anchorNode;
        if (!node || !body.contains(node)) return;
        const pEl = (node.nodeType === 1 ? node : node.parentElement)?.closest("p");
        this._selectedQuote = nfc(txt);
        this._selectedParaIdx = pEl ? Number(pEl.dataset.pidx || -1) : -1;
        try {
          const rect = sel.getRangeAt(0).getBoundingClientRect();
          pop.style.left = Math.max(10, Math.min(window.innerWidth - 330, rect.left)) + "px";
          pop.style.top = Math.max(60, Math.min(window.innerHeight - 210, rect.bottom + 8)) + "px";
        } catch (_) {}
        if (resBox) resBox.hidden = true;
        pop.hidden = false;
      };
      let selTimer = null;
      document.addEventListener("selectionchange", () => {
        const rv = document.getElementById("pwa-view-read");
        if (!rv || rv.hidden) return;
        window.clearTimeout(selTimer);
        selTimer = window.setTimeout(showSel, 240);
      });
      body.addEventListener("mouseup", showSel);
      body.addEventListener("touchend", () => window.setTimeout(showSel, 160), { passive: true });

      pop.querySelectorAll("[data-pwa-hl]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const bid = this.getActiveBookId();
          const chNum = Number(this.activeReadChapterNum || (this.activeChapterMeta && this.activeChapterMeta.chapter.chapter_number) || 1);
          if (!bid || !this._selectedQuote) return;
          const color = btn.getAttribute("data-pwa-hl") || "gold";
          const nowIso = new Date().toISOString();
          const cur = this.progressDoc.books[bid] || { book_id: bid, chapter_number: chNum };
          const anns = Array.isArray(cur.annotations) ? cur.annotations.slice() : [];
          anns.unshift({
            id: "ann_" + Date.now(),
            chapter_number: chNum,
            paragraph_idx: this._selectedParaIdx,
            quote: this._selectedQuote.slice(0, 220),
            color,
            device_name: this.cfg.deviceName,
            created_at: nowIso,
            updated_at: nowIso
          });
          cur.annotations = anns;
          cur.updated_at = nowIso;
          this.progressDoc.books[bid] = cur;
          this.saveLocalProgress();
          this.applyPwaHighlightsToProse();
          this.renderReadDrawerHighlights();
          hidePop();
          this.syncProgress("highlight").catch(() => {});
          this.toast(`✓ Đã đánh dấu Highlight Ch.${chNum} (Sync V3)!`);
        });
      });

      document.getElementById("btn-pwa-sel-dict")?.addEventListener("click", async () => {
        if (!resBox || !this._selectedQuote) return;
        resBox.hidden = false;
        const term = this._selectedQuote.toLowerCase();
        const dict = await this.loadCompactDict();
        const out = [];
        if (this._codexBundle && Array.isArray(this._codexBundle.characters)) {
          const maxCh = this.getCodexMaxChapter(this.getActiveBookId());
          const chMatch = this._codexBundle.characters.find((c) => Number(c.unlock_chapter || 1) <= maxCh &&
            (nfc(c.name).toLowerCase() === term || (c.aliases || []).some((a) => nfc(a).toLowerCase() === term)));
          if (chMatch) {
            const rm = resolveCharacterMilestone(chMatch, maxCh);
            out.push(`🎭 ${rm.name} (${rm.realm || rm.role || ""}): ${rm.bio || ""}`);
          }
        }
        if (dict && dict[term]) out.push(`📖 Từ điển: ${dict[term]}`);
        resBox.textContent = out.length ? out.join("\n\n") : `Chưa có mục từ điển/Codex cho "${this._selectedQuote}" (≤ Ch.${this.getCodexMaxChapter(this.getActiveBookId())}).`;
      });
    },

    applyPwaHighlightsToProse() {
      const body = document.getElementById("pwa-read-body");
      const bid = this.getActiveBookId();
      const chNum = Number(this.activeReadChapterNum || 0);
      if (!body || !bid || !chNum) return;
      const cur = this.progressDoc.books && this.progressDoc.books[bid];
      const anns = ((cur && cur.annotations) || []).filter((a) => !a.deleted && Number(a.chapter_number) === chNum);
      body.querySelectorAll("p[data-pidx]").forEach((p) => {
        p.classList.remove("hl-gold", "hl-mint", "hl-sky", "hl-rose");
        const idx = Number(p.dataset.pidx || -1);
        const txt = p.textContent || "";
        const hit = anns.find((a) => (a.paragraph_idx >= 0 ? a.paragraph_idx === idx : Boolean(a.quote && txt.includes(a.quote))));
        if (hit) p.classList.add("hl-" + (hit.color || "gold"));
      });
    },

    switchReadDrawerTab(pane) {
      document.querySelectorAll("[data-pwa-drawer-tab]").forEach((b) => {
        const on = b.getAttribute("data-pwa-drawer-tab") === pane;
        b.classList.toggle("btn-primary", on);
        b.classList.toggle("btn-secondary", !on);
      });
      const filt = document.getElementById("pwa-toc-filter");
      if (filt) filt.hidden = pane !== "toc";
      const tocEl = document.getElementById("pwa-drawer-toc-list");
      const hlWrap = document.getElementById("pwa-drawer-hl-wrap");
      const hlEl = document.getElementById("pwa-drawer-hl-list");
      if (tocEl) tocEl.hidden = pane !== "toc";
      if (hlWrap) hlWrap.hidden = pane !== "highlights";
      if (hlEl) hlEl.hidden = pane !== "highlights";
      if (pane === "toc") this.renderReadDrawerToc();
      if (pane === "highlights") this.renderReadDrawerHighlights();
    },

    async renderReadDrawerToc() {
      const list = document.getElementById("pwa-drawer-toc-list");
      const titleEl = document.getElementById("pwa-drawer-title");
      if (!list) return;
      const bid = this.getActiveBookId();
      const q = (document.getElementById("pwa-toc-filter")?.value || "").trim().toLowerCase();
      if (!this.activeFullBookToc) {
        this.activeFullBookToc = await window.AkiZipReader.loadAkiBookToc(bid);
      }
      const mediaChs = new Set();
      const book = (this.libraryIndex && this.libraryIndex.books || []).find((b) => b.book_id === bid);
      if (book && Array.isArray(book.chapters)) book.chapters.forEach((c) => mediaChs.add(Number(c.chapter_number)));

      let entries = [];
      if (this.activeFullBookToc && Array.isArray(this.activeFullBookToc.chapters) && this.activeFullBookToc.chapters.length) {
        entries = this.activeFullBookToc.chapters;
        if (titleEl) titleEl.textContent = `☰ Mục lục (${entries.length} chương OPFS)`;
      } else if (book && Array.isArray(book.chapters)) {
        entries = book.chapters.map((c) => ({ chapter_number: c.chapter_number, title: c.chapter_title || `Chương ${c.chapter_number}` }));
        if (titleEl) titleEl.textContent = `☰ Mục lục (${entries.length} chương Media)`;
      }

      list.innerHTML = "";
      const makeTocBtn = (e) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pwa-toc-item" + (Number(e.chapter_number) === Number(this.activeReadChapterNum) ? " is-active" : "");
        const left = document.createElement("span");
        left.textContent = nfc(`Ch.${e.chapter_number} · ${e.title || ""}`);
        const right = document.createElement("span");
        right.textContent = mediaChs.has(Number(e.chapter_number)) ? "🎧🎬" : "📖";
        btn.append(left, right);
        btn.addEventListener("click", async () => {
          document.getElementById("pwa-read-drawer-backdrop").hidden = true;
          document.getElementById("pwa-read-drawer").hidden = true;
          await this.openReadChapter(bid, Number(e.chapter_number));
        });
        return btn;
      };

      // V45.0: Accordion grouped by Volume (100 ch / Quyển) for instant 2,898-ch rendering on iPhone!
      if (q || entries.length <= 100) {
        let shown = 0;
        for (const e of entries) {
          const label = nfc(`Ch.${e.chapter_number} · ${e.title || ""}`);
          if (q && !label.toLowerCase().includes(q)) continue;
          list.appendChild(makeTocBtn(e));
          shown++;
          if (shown >= 250) break;
        }
        return;
      }

      const VOL_SZ = 100;
      const curCh = Number(this.activeReadChapterNum || 1);
      for (let i = 0; i < entries.length; i += VOL_SZ) {
        const slice = entries.slice(i, i + VOL_SZ);
        const vNum = Math.floor(i / VOL_SZ) + 1;
        const firstN = slice[0].chapter_number;
        const lastN = slice[slice.length - 1].chapter_number;
        const hasCur = slice.some((e) => Number(e.chapter_number) === curCh);
        const det = document.createElement("details");
        det.className = "pwa-toc-vol";
        if (hasCur || (vNum === 1 && curCh <= 1)) det.open = true;
        const sum = document.createElement("summary");
        sum.textContent = `📚 Quyển ${vNum} · Ch.${firstN}–${lastN} (${slice.length} chương)` + (hasCur ? " 📍" : "");
        det.appendChild(sum);
        const body = document.createElement("div");
        body.className = "pwa-toc-vol-body";
        const fill = () => {
          if (body.dataset.filled) return;
          body.dataset.filled = "1";
          const frag = document.createDocumentFragment();
          slice.forEach((e) => frag.appendChild(makeTocBtn(e)));
          body.appendChild(frag);
        };
        if (det.open) fill();
        det.addEventListener("toggle", () => { if (det.open) fill(); });
        det.appendChild(body);
        list.appendChild(det);
      }
    },

    renderReadDrawerHighlights() {
      const list = document.getElementById("pwa-drawer-hl-list");
      const titleEl = document.getElementById("pwa-drawer-title");
      const bid = this.getActiveBookId();
      const cur = this.progressDoc.books && this.progressDoc.books[bid];
      const bms = ((cur && cur.bookmarks) || []).filter((x) => !x.deleted);
      const anns = ((cur && cur.annotations) || []).filter((x) => !x.deleted);
      if (titleEl && list && !list.hidden) titleEl.textContent = `🖍 Dấu & Highlight (${bms.length + anns.length})`;
      if (!list) return;
      list.innerHTML = "";
      if (!bms.length && !anns.length) {
        const em = document.createElement("div");
        em.className = "muted";
        em.textContent = "Chưa có dấu trang hoặc Highlight nào. Bấm 🔖 Lưu dấu hoặc bôi đen văn bản để đánh dấu.";
        list.appendChild(em);
        return;
      }
      anns.forEach((an) => {
        const card = document.createElement("div");
        card.className = "pwa-hl-card";
        const meta = document.createElement("div");
        meta.className = "muted";
        meta.style.fontSize = "11px";
        meta.textContent = `🖍 Highlight (${an.color || "gold"}) · Ch.${an.chapter_number}`;
        const q = document.createElement("div");
        q.textContent = nfc(an.quote || "");
        const row = document.createElement("div");
        row.className = "pwa-hl-actions";
        const bJump = document.createElement("button");
        bJump.type = "button"; bJump.className = "btn btn-secondary btn-sm"; bJump.textContent = `↪ Tới Ch.${an.chapter_number}`;
        bJump.addEventListener("click", async () => {
          document.getElementById("pwa-read-drawer-backdrop").hidden = true;
          document.getElementById("pwa-read-drawer").hidden = true;
          await this.openReadChapter(bid, Number(an.chapter_number), Number(an.paragraph_idx ?? -1));
        });
        const bDel = document.createElement("button");
        bDel.type = "button"; bDel.className = "btn btn-ghost btn-sm"; bDel.textContent = "🗑 Xóa";
        bDel.addEventListener("click", () => this.tombstoneDeleteItem(bid, "annotations", an.id));
        row.append(bJump, bDel);
        card.append(meta, q, row);
        list.appendChild(card);
      });
      bms.forEach((bm) => {
        const card = document.createElement("div");
        card.className = "pwa-hl-card";
        const meta = document.createElement("div");
        meta.textContent = nfc(`🔖 ${bm.label || ("Ch." + bm.chapter_number)}`);
        const row = document.createElement("div");
        row.className = "pwa-hl-actions";
        const bJump = document.createElement("button");
        bJump.type = "button"; bJump.className = "btn btn-secondary btn-sm"; bJump.textContent = `↪ Tới Ch.${bm.chapter_number}`;
        bJump.addEventListener("click", async () => {
          document.getElementById("pwa-read-drawer-backdrop").hidden = true;
          document.getElementById("pwa-read-drawer").hidden = true;
          await this.openReadChapter(bid, Number(bm.chapter_number), -1, Number(bm.scroll_pct || 0));
        });
        const bDel = document.createElement("button");
        bDel.type = "button"; bDel.className = "btn btn-ghost btn-sm"; bDel.textContent = "🗑 Xóa";
        bDel.addEventListener("click", () => this.tombstoneDeleteItem(bid, "bookmarks", bm.id));
        row.append(bJump, bDel);
        card.append(meta, row);
        list.appendChild(card);
      });
    },

    tombstoneDeleteItem(bid, field, id) {
      const cur = this.progressDoc.books && this.progressDoc.books[bid];
      if (!cur || !Array.isArray(cur[field])) return;
      const nowIso = new Date().toISOString();
      cur[field] = cur[field].map((x) => x.id === id ? Object.assign({}, x, { deleted: true, deleted_at: nowIso, updated_at: nowIso }) : x);
      cur.updated_at = nowIso;
      this.saveLocalProgress();
      this.applyPwaHighlightsToProse();
      this.renderReadDrawerHighlights();
      this.syncProgress("delete_" + field).catch(() => {});
      this.toast("✓ Đã xóa (lưu tombstone Sync V3 chống hồi sinh).");
    },

    exportBookmarksHighlightsMd() {
      const bid = this.getActiveBookId();
      const cur = this.progressDoc.books && this.progressDoc.books[bid];
      const bms = ((cur && cur.bookmarks) || []).filter((x) => !x.deleted);
      const anns = ((cur && cur.annotations) || []).filter((x) => !x.deleted);
      const title = nfc(this.activeBookTitle || "AKI Reader");
      const lines = [`# Dấu trang & Highlight · ${title}`, ``, `- Xuất lúc: ${new Date().toISOString()}`, `- Thiết bị: ${this.cfg.deviceName}`, ``, `## Highlights (${anns.length})`, ``];
      anns.forEach((a) => lines.push(`- **[Ch.${a.chapter_number}]** (${a.color || "gold"}): "${nfc(a.quote || "")}"`));
      lines.push(``, `## Dấu trang (${bms.length})`, ``);
      bms.forEach((b) => lines.push(`- **Ch.${b.chapter_number}**: ${nfc(b.label || "")}`));
      const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aki-notes-${bid.slice(0, 10)}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.toast(`✓ Đã xuất ${anns.length} highlight & ${bms.length} dấu trang ra tệp .md!`);
    },

    async downloadFullBookText() {
      const books = (this.libraryIndex && this.libraryIndex.books) || [];
      const book = books.find((b) => b.book_id === this.activeBookId) || books[0] || null;
      const bid = (book && book.book_id) || this.getActiveBookId();
      this.toast("📚 Đang tải gói chữ toàn bộ sách (full_text_pack.akibook)…");
      try {
        const ftp = book && book.full_text_pack;
        let url = ftp && ftp.download_url;
        let fid = ftp && ftp.file_id;
        let sha = (ftp && ftp.sha256) || "";
        if (!url && !fid && this.accessToken) {
          const f = await this.findDriveFileByName("full_text_pack.akibook");
          if (f && f.id) fid = f.id;
        }
        if (!url && fid) url = `${this.cfg.apiBase}/drive/v3/files/${encodeURIComponent(fid)}?alt=media`;
        if (!url) throw new Error("Chưa thấy full_text_pack.akibook trên Drive — hãy chạy Sync-Drive-5TB.bat trên PC.");
        if (!this.hasValidDriveToken() && url.startsWith("https://www.googleapis.com")) {
          this._pendingAfterLogin = () => this.downloadFullBookText();
          this.toast("🔒 Chưa đăng nhập Google Drive trong phiên này — đang mở đăng nhập để tự tải sách chữ…");
          this.connectGoogleDrive();
          return;
        }
        const headers = this.accessToken ? { Authorization: "Bearer " + this.accessToken } : {};
        const resp = await fetch(url, { headers });
        if (!resp.ok) throw new Error(await this.formatDriveHttpError(resp, "Tải sách chữ"));
        const res = await window.AkiZipReader.unpackAkiBookStream(resp, bid, sha);
        this.activeFullBookToc = res.toc;
        this.activeBookId = bid;
        this.activeBookTitle = (res.toc && res.toc.title) || (book && book.title) || "Sách";
        const btn = document.getElementById("btn-download-fullbook");
        if (btn) btn.textContent = `✓ Toàn bộ sách chữ (${res.totalChapters} chương · OPFS)`;
        this.toast(`✓ Đã lưu toàn bộ ${res.totalChapters} chương chữ offline (OPFS)!`);
        this.renderReadDrawerToc();
      } catch (e) {
        this.toast("Lỗi tải sách chữ: " + e.message);
      }
    },

    async openReadChapter(bookId, chNum, highlightParaIdx, targetScrollPct) {
      const bid = bookId || this.getActiveBookId();
      const target = Math.max(1, Number(chNum) || 1);
      this.activeBookId = bid;
      let chData = null;

      // 1. Already unpacked media chapter matches?
      if (this.activeUnpacked && this.activeUnpacked.chapter && Number(this.activeUnpacked.chapter.chapter_number) === target) {
        chData = {
          chapter_number: target,
          book_title: this.activeUnpacked.chapter.book_title,
          title: this.activeUnpacked.chapter.chapter_title,
          paragraphs: this.activeUnpacked.chapter.paragraphs
        };
      }
      // 2. Try OPFS full_text_pack.akibook (any chapter 1..2950!)
      if (!chData) {
        chData = await window.AkiZipReader.loadAkiBookChapter(bid, target);
      }
      // 3. Fallback: media chapter from libraryIndex
      if (!chData && this.libraryIndex && Array.isArray(this.libraryIndex.books)) {
        const b = this.libraryIndex.books.find((x) => x.book_id === bid) || this.libraryIndex.books[0];
        const mCh = b && (b.chapters || []).find((c) => Number(c.chapter_number) === target);
        if (b && mCh) {
          await this.openAkiChap(b, mCh, "read");
          return;
        }
      }
      if (!chData) {
        this.toast(`Ch.${target} chưa có offline — bấm "📚 Tải toàn bộ sách chữ" để đọc đủ cả bộ!`);
        return;
      }

      this.activeReadChapterNum = target;
      const bTitle = nfc(chData.book_title || this.activeBookTitle || "Xích Tâm Tuần Thiên");
      document.getElementById("pwa-read-title").textContent = nfc(`Ch.${target} · ${bTitle}`);
      document.getElementById("pwa-read-heading").textContent = nfc(chData.title || `Chương ${target}`);
      const body = document.getElementById("pwa-read-body");
      body.innerHTML = "";
      const paras = Array.isArray(chData.paragraphs) ? chData.paragraphs.map(nfc) : [];
      const headNorm = nfc(chData.title || "").trim().toLowerCase();
      if (paras.length > 1 && String(paras[0] || "").trim().toLowerCase() === headNorm) paras.shift();
      paras.forEach((line, idx) => {
        const p = document.createElement("p");
        p.dataset.pidx = String(idx);
        p.textContent = line;
        body.appendChild(p);
      });
      this.applyPwaHighlightsToProse();
      this.switchTab("read");

      // Scroll restoration
      const saved = this.progressDoc.books && this.progressDoc.books[bid];
      if (Number(highlightParaIdx) >= 0) {
        const pEl = body.querySelector(`p[data-pidx="${highlightParaIdx}"]`);
        if (pEl) window.setTimeout(() => pEl.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
      } else if (Number(targetScrollPct) > 0) {
        window.setTimeout(() => {
          const h = document.documentElement.scrollHeight - window.innerHeight;
          if (h > 0) window.scrollTo({ top: (targetScrollPct / 100) * h, behavior: "instant" });
        }, 60);
      } else if (saved && Number(saved.read_chapter) === target && Number(saved.read_scroll_pct) > 2) {
        const pct = Number(saved.read_scroll_pct);
        window.setTimeout(() => {
          const h = document.documentElement.scrollHeight - window.innerHeight;
          if (h > 0) window.scrollTo({ top: (pct / 100) * h, behavior: "instant" });
        }, 60);
      } else {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      this.recordReadProgress(this.computeReadScrollPct());
    },

    async stepReadChapter(delta) {
      const bid = this.getActiveBookId();
      const cur = Number(this.activeReadChapterNum || (this.activeChapterMeta && this.activeChapterMeta.chapter.chapter_number) || 1);
      if (this.activeFullBookToc && Array.isArray(this.activeFullBookToc.chapters)) {
        const idx = this.activeFullBookToc.chapters.findIndex((c) => Number(c.chapter_number) === cur);
        const nxt = idx >= 0 ? this.activeFullBookToc.chapters[idx + delta] : null;
        if (nxt) { await this.openReadChapter(bid, Number(nxt.chapter_number)); return; }
      }
      const nextNum = Math.max(1, cur + delta);
      await this.openReadChapter(bid, nextNum);
    },

    async stepMediaChapter(delta, autoPlay) {
      if (!this.activeChapterMeta || !this.libraryIndex) return;
      const b = (this.libraryIndex.books || []).find((x) => x.book_id === this.activeChapterMeta.book_id);
      if (!b || !Array.isArray(b.chapters)) return;
      const curNum = Number(this.activeChapterMeta.chapter.chapter_number);
      const idx = b.chapters.findIndex((c) => Number(c.chapter_number) === curNum);
      const target = idx >= 0 ? b.chapters[idx + delta] : null;
      if (!target) return;
      // V45.0 Pre-buffered Blob URL Queue: swap audio.src in-place on SAME unlocked <audio> for iOS background playback!
      const pre = this._prebufferedNext;
      if (delta === 1 && pre && pre.bookId === b.book_id && Number(pre.chNum) === Number(target.chapter_number) && pre.unpacked) {
        this._prebufferedNext = null;
        this._preloadedKey = "";
        const oldUnpacked = this.activeUnpacked;
        this.activeUnpacked = pre.unpacked;
        this._lastCacheKey = pre.cacheKey;
        this.activeBookId = b.book_id;
        this.activeBookTitle = b.title;
        this.activeReadChapterNum = Number(target.chapter_number);
        this.activeChapterMeta = { book_id: b.book_id, book_title: b.title, chapter: target };
        this.renderUnpackedChapter(pre.unpacked);
        if (oldUnpacked) { try { oldUnpacked.revokeAll(); } catch (_) {} }
        if (autoPlay) {
          const audio = document.getElementById("pwa-audio");
          if (audio) {
            audio.playbackRate = this.playbackRate;
            audio.play().catch(() => {
              this.toast("iOS tạm khóa tự phát nền — bấm ▶ trên màn hình khóa để tiếp tục.");
            });
          }
        }
        this.toast(`⏭ Chuyển liền mạch sang Ch.${target.chapter_number} (Đã tải sẵn)!`);
        // V51.2: Immediately top-up the rolling 5-chapter ahead buffer!
        this.prefetchNextChapters(5);
        return;
      }
      this.toast(`⏭ Chuyển sang Ch.${target.chapter_number}…`);
      await this.openAkiChap(b, target, "listen");
      if (autoPlay) {
        const audio = document.getElementById("pwa-audio");
        if (audio) {
          audio.playbackRate = this.playbackRate;
          audio.play().catch(() => {
            this.toast("iOS/Trình duyệt tạm khóa tự phát nền — bấm ▶ trên màn hình khóa để tiếp tục.");
          });
        }
      }
    },

    async cropImageToSquareDataUri(file, size) {
      const bmp = await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = (e) => { URL.revokeObjectURL(url); reject(new Error("Không đọc được ảnh")); };
        img.src = url;
      });
      const side = Math.min(bmp.naturalWidth || bmp.width, bmp.naturalHeight || bmp.height);
      const sx = Math.floor(((bmp.naturalWidth || bmp.width) - side) / 2);
      const sy = Math.floor(((bmp.naturalHeight || bmp.height) - side) / 2);
      const canvas = document.createElement("canvas");
      canvas.width = size || 512;
      canvas.height = size || 512;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bmp, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/webp", 0.84);
    },

    hasValidDriveToken() {
      if (!this.accessToken) return false;
      try {
        const exp = Number(sessionStorage.getItem("aki_pwa_drive_exp") || 0);
        if (exp > 0 && Date.now() >= exp) {
          this.clearDriveToken();
          return false;
        }
      } catch (_) {}
      return true;
    },

    clearDriveToken() {
      this.accessToken = "";
      try {
        sessionStorage.removeItem("aki_pwa_drive_token");
        sessionStorage.removeItem("aki_pwa_drive_exp");
      } catch (_) {}
      this.updateNetPill("🔒 Phiên Drive hết hạn · Bấm kết nối", true);
    },

    async formatDriveHttpError(resp, label) {
      let detail = "";
      try {
        const j = await resp.clone().json();
        detail = (j && j.error && j.error.message) ? j.error.message : "";
      } catch (_) {}
      if (resp.status === 401) {
        this.clearDriveToken();
        return `${label}: Phiên Google Drive đã hết hạn (HTTP 401). Hãy bấm "☁ Kết nối Google Drive" để đăng nhập lại.`;
      }
      if (resp.status === 403) {
        if (!this.accessToken) {
          return `${label}: Bạn chưa đăng nhập Google Drive trong phiên này (HTTP 403). Bấm "☁ Kết nối Google Drive" trước khi tải!`;
        }
        return `${label} bị từ chối quyền (HTTP 403${detail ? ": " + detail : ""}). Hãy bấm "☁ Kết nối Google Drive" và chọn đúng tài khoản Google đã sync trên PC.`;
      }
      return `${label} thất bại: HTTP ${resp.status}${detail ? " (" + detail + ")" : ""}`;
    },

    async connectGoogleDrive(opts) {
      const options = opts || {};
      if (isLocalDebugOrigin() && this.cfg.apiBase !== "https://www.googleapis.com") {
        this.accessToken = this.accessToken || "mock-token";
        this.updateNetPill();
        if (!options.skipPostActions) await this.loadLibraryIndex();
        return true;
      }
      if (!this.cfg.clientId) {
        this.switchTab("cloud");
        this.toast("Hãy nhập Google OAuth Client ID (scope drive.file) trước.");
        return false;
      }
      if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        try {
          await new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "https://accounts.google.com/gsi/client";
            s.onload = resolve;
            s.onerror = () => reject(new Error("Không tải được Google Identity Services"));
            document.head.appendChild(s);
          });
        } catch (e) {
          this.toast(e.message);
          return false;
        }
      }
      if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) return false;
      return await new Promise((resolve) => {
        let settled = false;
        const done = (ok) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };
        const timer = window.setTimeout(() => done(false), 90000);
        try {
          const tc = window.google.accounts.oauth2.initTokenClient({
            client_id: this.cfg.clientId,
            scope: DRIVE_SCOPE,
            error_callback: () => {
              window.clearTimeout(timer);
              done(false);
            },
            callback: async (resp) => {
              window.clearTimeout(timer);
              if (resp && resp.access_token) {
                this.accessToken = resp.access_token;
                try {
                  const ttlSec = Math.max(300, Number(resp.expires_in || 3500) - 90);
                  sessionStorage.setItem("aki_pwa_drive_token", resp.access_token);
                  sessionStorage.setItem("aki_pwa_drive_exp", String(Date.now() + ttlSec * 1000));
                } catch (_) {}
                this.updateNetPill("☁ Drive Online", false);
                if (!options.skipPostActions) {
                  this.toast("✓ Đã kết nối Google Drive 5TB (scope drive.file)!");
                  await this.loadLibraryIndex();
                  await this.loadPwaCodex(true, true).catch(() => {});
                  await this.syncProgress("login");
                  const pending = this._pendingAfterLogin;
                  this._pendingAfterLogin = null;
                  if (typeof pending === "function") {
                    try { await pending(); } catch (_) {}
                  }
                }
                done(true);
              } else {
                done(false);
              }
            }
          });
          tc.requestAccessToken(options.prompt !== undefined ? { prompt: options.prompt } : {});
        } catch (err) {
          window.clearTimeout(timer);
          this.toast("Lỗi đăng nhập Google Drive: " + (err && err.message || err));
          done(false);
        }
      });
    },

    // V51.2: True 1-Click All-Device Sync (Auto-Login Drive -> Library -> Codex + 100 Portraits -> Voices -> 2-Way CRDT Progress -> 5-Chapter Prefetch)
    async oneClickFullSync(onStage) {
      const report = (msg) => {
        if (typeof onStage === "function") {
          try { onStage(msg); } catch (_) {}
        }
      };
      let loggedIn = this.hasValidDriveToken();
      if (!loggedIn) {
        report("🔐 Đang đăng nhập Google Drive…");
        this.toast("🔐 Đang tự động đăng nhập Google Drive 5TB…");
        loggedIn = await this.connectGoogleDrive({ skipPostActions: true });
      }
      if (!loggedIn && !this.accessToken) {
        this.toast("⚠️ Chưa đăng nhập được Google Drive — đang làm mới từ dữ liệu Offline trong máy.");
        await this.loadLibraryIndex().catch(() => {});
        await this.loadPwaCodex(false, false).catch(() => {});
        return { ok: false, loggedIn: false, reason: "drive_login_cancelled" };
      }

      const summary = { ok: true, loggedIn: true, chapters: 0, codexChars: 0, progressSynced: false, remoteRefreshed: false };
      report("📚 Tải danh sách chương…");
      await this.loadLibraryIndex().catch(() => {});
      if (this.libraryIndex && Array.isArray(this.libraryIndex.books)) {
        summary.chapters = this.libraryIndex.books.reduce((acc, b) => acc + ((b.chapters || []).length), 0);
      }

      report("🎭 Tải Bách khoa & ảnh nhân vật…");
      const cx = await this.loadPwaCodex(false, true).catch(() => null);
      if (cx && Array.isArray(cx.characters)) summary.codexChars = cx.characters.length;

      report("🎙 Cập nhật kho giọng…");
      await this.loadVoiceAuditionArena(true).catch(() => {});

      report("☁️ Đồng bộ tiến độ 2 chiều…");
      await this.syncProgress("one_click_sync").catch(() => {});
      summary.progressSynced = true;

      if (window.V48RemotePWA && typeof window.V48RemotePWA.refreshAll === "function") {
        report("💻 Cập nhật trạng thái PC…");
        await window.V48RemotePWA.refreshAll(true).catch(() => {});
        summary.remoteRefreshed = true;
      }

      // Immediately refresh active book's dual progress & trigger 5-chapter prefetch!
      const bid = this.getActiveBookId();
      if (bid && this.progressDoc && this.progressDoc.books && this.progressDoc.books[bid]) {
        this.renderDualProgressBanner(this.progressDoc.books[bid]);
        this.renderOtherDeviceBanner(this.progressDoc.books[bid]);
      }
      this.prefetchNextChapters(5);
      this.toast(`✅ Đồng bộ hoàn tất: ${summary.chapters} chương · ${summary.codexChars} nhân vật (có ảnh) · Tiến độ 2 chiều!`);
      return summary;
    },

    async syncNow() {
      return await this.oneClickFullSync();
    },

    async driveFetch(path, opts) {
      const headers = Object.assign({}, (opts && opts.headers) || {});
      if (this.accessToken) headers["Authorization"] = "Bearer " + this.accessToken;
      return fetch(this.cfg.apiBase + path, Object.assign({}, opts, { headers }));
    },

    async findDriveFileByName(name) {
      const q = encodeURIComponent(`name='${name}' and trashed=false`);
      const r = await this.driveFetch(`/drive/v3/files?q=${q}&fields=files(id,name,appProperties,headRevisionId)`);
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
    },

    async loadLibraryIndex() {
      let idx = null;
      let authExpired = false;
      try {
        if (this.accessToken) {
          const f = await this.findDriveFileByName("library_index.json");
          if (f && f.id) {
            const resp = await this.driveFetch(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`);
            if (resp.status === 401) authExpired = true;
            else if (resp.ok) {
              idx = await resp.json();
              const cache = await caches.open(AKICHAP_CACHE);
              await cache.put("./_offline/library_index.json", new Response(JSON.stringify(idx), { headers: { "Content-Type": "application/json" } }));
              this.updateNetPill("☁ Drive Online", false);
            }
          }
        }
      } catch (err) {
        if (String(err && err.message || "").includes("401")) authExpired = true;
      }

      if (authExpired) {
        this.accessToken = "";
        this.updateNetPill("🔒 Phiên Drive hết hạn · Bấm kết nối", true);
        this.toast("Phiên Google Drive đã hết hạn — hãy bấm Kết nối Google Drive lại.");
      }

      if (!idx) {
        try {
          const cache = await caches.open(AKICHAP_CACHE);
          const cached = await cache.match("./_offline/library_index.json");
          if (cached) {
            idx = await cached.json();
            this.updateNetPill(this.accessToken ? "☁ Drive Online" : "🔒 Offline / Chưa đăng nhập", !this.accessToken);
          }
        } catch (_) {}
      }

      if (idx) {
        this.libraryIndex = idx;
        const books = idx.books || [];
        if (books.length > 0) {
          const picked = books.find((b) => b.book_id === this.activeBookId) || books.find((b) => b.book_id === this.progressDoc.last_book_id) || books[0];
          await this.selectPwaBook(picked.book_id, true);
        } else {
          await this.renderLibraryCards();
        }
      } else {
        const grid = document.getElementById("pwa-chapter-grid");
        if (grid) {
          grid.innerHTML = "";
          const em = document.createElement("div");
          em.className = "muted";
          em.textContent = "Bấm \"☁ Kết nối Google Drive\" để tải thư viện sách chữ + 94 chương Media & 16 Gói bỏ túi 6 chương, hoặc \"📂 Mở tệp .akichap\" trực tiếp.";
          grid.appendChild(em);
        }
      }
    },

    async selectPwaBook(bookId, silent) {
      const books = (this.libraryIndex && this.libraryIndex.books) || [];
      const book = books.find((b) => b.book_id === bookId) || books[0];
      if (!book) return;
      this.activeBookId = book.book_id;
      this.activeBookTitle = nfc(book.title || "Sách");
      this._codexCustomMaxCh = 0;
      this._codexBundle = null;
      this.activeFullBookToc = await window.AkiZipReader.loadAkiBookToc(this.activeBookId);
      const btnFull = document.getElementById("btn-download-fullbook");
      if (btnFull) {
        if (this.activeFullBookToc) {
          btnFull.textContent = `✓ Toàn bộ sách chữ (${this.activeFullBookToc.total_chapters || this.activeFullBookToc.chapters.length} chương · OPFS)`;
        } else if (book.full_text_pack) {
          const mb = ((book.full_text_pack.bytes || 0) / (1024 * 1024)).toFixed(1);
          btnFull.textContent = `📚 Tải toàn bộ sách chữ (${mb} MB)`;
        } else {
          btnFull.textContent = "📚 Tải toàn bộ sách chữ";
        }
      }
      const savedBook = this.progressDoc.books && this.progressDoc.books[book.book_id];
      this.renderDualProgressBanner(savedBook);
      this.renderOtherDeviceBanner(savedBook);
      await this.renderLibraryCards();
      this.loadPwaCodex(true).catch(() => {});
      if (!silent) this.toast(`📚 Đã chuyển sang "${this.activeBookTitle}"!`);
    },

    renderDualProgressBanner(entry) {
      const ban = document.getElementById("pwa-dual-progress-banner");
      const txt = document.getElementById("pwa-dual-progress-text");
      if (!ban || !txt) return;
      const parts = [];
      if (entry && Number(entry.read_chapter) > 0) {
        parts.push(`📖 Đang đọc: Ch.${entry.read_chapter}${entry.read_scroll_pct ? ` (${Math.round(entry.read_scroll_pct)}%)` : ""}`);
      }
      if (entry && Number(entry.chapter_number) > 0 && Number(entry.current_sec || 0) > 0) {
        parts.push(`🎧 Đang nghe: Ch.${entry.chapter_number} · ${fmtTime(entry.current_sec)}`);
      }
      if (parts.length) {
        txt.textContent = parts.join("   |   ");
        ban.hidden = false;
      } else {
        ban.hidden = true;
      }
    },

    async renderLibraryCards() {
      const grid = document.getElementById("pwa-chapter-grid");
      const shelfWrap = document.getElementById("pwa-books-shelf-wrap");
      const shelf = document.getElementById("pwa-books-shelf");
      if (!grid || !this.libraryIndex) return;
      const q = (document.getElementById("pwa-ch-search")?.value || "").trim().toLowerCase();
      const cache = await caches.open(AKICHAP_CACHE);
      const books = this.libraryIndex.books || [];

      // V44.0 Real Multi-Book Shelf!
      if (shelfWrap && shelf && books.length > 0) {
        shelfWrap.hidden = false;
        shelf.innerHTML = "";
        books.forEach((bk) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "pwa-book-card" + (bk.book_id === this.activeBookId ? " is-active" : "");
          btn.dataset.bookId = bk.book_id;
          const t = document.createElement("div");
          t.className = "pwa-book-card-title";
          t.textContent = nfc(bk.title || bk.book_id);
          const m = document.createElement("div");
          m.className = "pwa-book-card-meta";
          const mediaN = (bk.chapters || []).length;
          const textN = bk.total_text_chapters || (bk.full_text_pack && bk.full_text_pack.chapters_count) || 0;
          const badges = [];
          if (textN > 0) badges.push(`📖 ${textN} chương chữ`);
          if (mediaN > 0) badges.push(`🎬🎧 ${mediaN} chương Media`);
          if (bk.codex_file_id) badges.push("🧭 Bách khoa");
          m.textContent = badges.join(" · ") || "Sách đồng bộ";
          btn.append(t, m);
          btn.addEventListener("click", () => this.selectPwaBook(bk.book_id, false));
          shelf.appendChild(btn);
        });
      }

      const activeBook = books.find((b) => b.book_id === this.activeBookId) || books[0];
      if (activeBook) {
        document.getElementById("pwa-hero-title").textContent = nfc(activeBook.title || "Thư viện AKI Cloud");
      }

      grid.innerHTML = "";
      const opfsList = await window.AkiZipReader.listOpfsChapters();
      const opfsByKey = new Map(opfsList.map((x) => [x.key, x]));

      if (activeBook) {
        const chs = activeBook.chapters || [];
        // Text-only / Qwen4-analyzed books with 0 media chapters still open cleanly in Đọc + Bách khoa!
        if (!chs.length) {
          const card = document.createElement("div");
          card.className = "ch-card";
          const title = document.createElement("div");
          title.className = "ch-card-title";
          title.textContent = nfc(`📖 ${activeBook.title} (Bản Sách Chữ & Bách Khoa)`);
          const meta = document.createElement("div");
          meta.className = "ch-card-meta";
          const tn = activeBook.total_text_chapters || (activeBook.full_text_pack && activeBook.full_text_pack.chapters_count) || 0;
          meta.textContent = tn > 0
            ? `Gói chữ đầy đủ ${tn} chương · Không cần tranh/audio vẫn đọc mượt & xem Bách khoa 0% spoiler.`
            : "Bấm Tải toàn bộ sách chữ để đọc offline trên thiết bị này.";
          const acts = document.createElement("div");
          acts.className = "ch-card-actions";
          const bRead = document.createElement("button");
          bRead.type = "button"; bRead.className = "btn btn-primary btn-sm"; bRead.textContent = "📖 Đọc từ Ch.1";
          bRead.addEventListener("click", async () => {
            if (!this.activeFullBookToc) await this.downloadFullBookText();
            await this.openReadChapter(activeBook.book_id, 1);
          });
          const bCodex = document.createElement("button");
          bCodex.type = "button"; bCodex.className = "btn btn-secondary btn-sm"; bCodex.textContent = "🧭 Mở Bách khoa";
          bCodex.addEventListener("click", () => this.switchTab("codex"));
          acts.append(bRead, bCodex);
          card.append(title, meta, acts);
          grid.appendChild(card);
          return;
        }

        for (const ch of chs) {
          const hay = `${activeBook.title} ch.${ch.chapter_number} ${ch.chapter_title || ""}`.toLowerCase();
          if (q && !hay.includes(q)) continue;
          const cacheKey = `./_offline/${activeBook.book_id}/ch_${ch.chapter_number}.akichap`;
          const sKey = window.AkiZipReader.sanitizeKey(cacheKey);
          const opfsEntry = opfsByKey.get(sKey) || null;
          const isCached = Boolean(opfsEntry) || Boolean(await cache.match(cacheKey));
          const hasLighterUpdate = Boolean(opfsEntry && ch.sha256 && opfsEntry.pack_sha256 !== String(ch.sha256));

          const card = document.createElement("div");
          card.className = "ch-card";
          const title = document.createElement("div");
          title.className = "ch-card-title";
          title.textContent = nfc(`${activeBook.title} · Ch.${ch.chapter_number}`);
          const meta = document.createElement("div");
          meta.className = "ch-card-meta";
          const mb = ((ch.bytes || 0) / (1024 * 1024)).toFixed(1);
          const opfsMb = opfsEntry ? (opfsEntry.bytes / (1024 * 1024)).toFixed(1) : "";
          meta.textContent = nfc(
            `${ch.chapter_title || ""} · ${ch.panels_count || 0} tranh · ${fmtTime(ch.duration_sec)} · ${mb} MB` +
            (hasLighterUpdate ? ` · ⚠ Bản máy cũ ${opfsMb} MB` : (isCached ? " · ✓ Offline" : ""))
          );
          const actions = document.createElement("div");
          actions.className = "ch-card-actions";
          const btnOpen = document.createElement("button");
          btnOpen.type = "button";
          btnOpen.className = "btn btn-primary btn-sm";
          btnOpen.textContent = isCached ? "▶ Mở (Offline)" : "☁ Tải & Mở";
          btnOpen.addEventListener("click", () => this.openAkiChap(activeBook, ch, "listen"));
          const btnCinema = document.createElement("button");
          btnCinema.type = "button";
          btnCinema.className = "btn btn-secondary btn-sm";
          btnCinema.textContent = "🎬 Cinema";
          btnCinema.addEventListener("click", () => this.openAkiChap(activeBook, ch, "cinema"));
          actions.append(btnOpen, btnCinema);

          if (hasLighterUpdate) {
            const btnUpd = document.createElement("button");
            btnUpd.type = "button";
            btnUpd.className = "btn btn-accent btn-sm pwa-btn-lighter-update";
            btnUpd.textContent = `🔄 Cập nhật gói nhẹ hơn (${opfsMb} → ${mb} MB)`;
            btnUpd.addEventListener("click", async () => {
              await window.AkiZipReader.deleteOpfsChapter(cacheKey);
              await this.openAkiChap(activeBook, ch, "listen");
              await this.renderLibraryCards();
            });
            actions.appendChild(btnUpd);
          }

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
      const expectedSha = String(ch.sha256 || "");
      // V45.0 Offline-First: check OPFS with sha256 first; if offline/unauthenticated, accept existing OPFS copy with ZERO login popup / ZERO 403!
      let opfsHit = await window.AkiZipReader.openFromOpfs(cacheKey, expectedSha);
      if (!opfsHit && !this.hasValidDriveToken()) {
        opfsHit = await window.AkiZipReader.openFromOpfs(cacheKey, "");
      }
      if (opfsHit) {
        this.updateNetPill("✈ Offline (OPFS)", false);
        return { unpacked: opfsHit, fromCache: true, cacheKey };
      }
      const protectedKeys = this.getOpfsProtectedKeys(book, ch);
      const cache = await caches.open(AKICHAP_CACHE);
      const cached = await cache.match(cacheKey);
      if (cached && (!expectedSha || !this.hasValidDriveToken())) {
        const unpacked = await window.AkiZipReader.unpackAkiChapStream(cached, cacheKey, expectedSha, { protectedKeys });
        return { unpacked, fromCache: true, cacheKey };
      }
      if (!ch.file_id && !ch.download_url) {
        throw new Error("Chương chưa có file_id từ Google Drive.");
      }
      const url = ch.download_url || `${this.cfg.apiBase}/drive/v3/files/${encodeURIComponent(ch.file_id)}?alt=media`;
      if (!this.hasValidDriveToken() && url.startsWith("https://www.googleapis.com")) {
        const err = new Error("NEEDS_DRIVE_LOGIN");
        err.code = "NEEDS_DRIVE_LOGIN";
        throw err;
      }
      const headers = this.accessToken ? { Authorization: "Bearer " + this.accessToken } : {};
      const resp = await fetch(url, { headers });
      if (!resp.ok) throw new Error(await this.formatDriveHttpError(resp, "Tải .akichap"));
      const unpacked = await window.AkiZipReader.unpackAkiChapStream(resp, cacheKey, expectedSha, { protectedKeys });
      return { unpacked, fromCache: unpacked.storageMode === "opfs_fflate_stream", cacheKey };
    },

    async openAkiChap(book, ch, targetTab) {
      this.toast(`Đang mở Ch.${ch.chapter_number} (fflate + OPFS)…`);
      try {
        this.releaseActiveMedia();
        const { unpacked, fromCache, cacheKey } = await this.fetchAkiChapResponse(book, ch);
        this._lastCacheKey = cacheKey;
        this.activeBookId = book.book_id;
        this.activeBookTitle = book.title;
        this.activeReadChapterNum = Number(ch.chapter_number);
        this.activeChapterMeta = { book_id: book.book_id, book_title: book.title, chapter: ch };
        this.activeUnpacked = unpacked;
        this.renderUnpackedChapter(unpacked);
        const btnOff = document.getElementById("btn-save-offline");
        if (btnOff) btnOff.textContent = fromCache ? `✓ Đã lưu Offline (${unpacked.storageMode})` : "⬇ Lưu offline chương này (~20 MB)";

        const saved = this.progressDoc.books && this.progressDoc.books[book.book_id];
        const audio = document.getElementById("pwa-audio");
        if (saved && Number(saved.chapter_number) === Number(ch.chapter_number) && saved.current_sec > 5 && audio) {
          // V43.0: Auto-rewind -3s on resume so listener catches context cleanly
          const resumeSec = Math.max(0, Number(saved.current_sec) - 3);
          const applySeek = () => {
            audio.playbackRate = this.playbackRate;
            if (resumeSec < audio.duration) audio.currentTime = resumeSec;
          };
          if (audio.readyState >= 1) applySeek();
          else audio.addEventListener("loadedmetadata", applySeek, { once: true });
        }
        this.renderOtherDeviceBanner(saved);
        this.switchTab(targetTab || "listen");
        this.toast(fromCache ? `✓ Ch.${ch.chapter_number} sẵn sàng (${unpacked.storageMode})!` : `✓ Đã tải & giải nén Ch.${ch.chapter_number}!`);
        // V51.2: Automatically prefetch next 5 chapters sequentially into OPFS for gapless playback!
        this.prefetchNextChapters(5);
      } catch (e) {
        if (e && e.code === "NEEDS_DRIVE_LOGIN") {
          this._pendingAfterLogin = () => this.openAkiChap(book, ch, targetTab);
          this.toast(`🔒 Chưa kết nối Google Drive trong phiên này — đang mở đăng nhập để tự tải Ch.${ch.chapter_number}…`);
          this.connectGoogleDrive();
          return;
        }
        this.toast("Lỗi mở .akichap: " + e.message);
      }
    },

    renderUnpackedChapter(unpacked) {
      const ch = unpacked.chapter;
      this.activeReadChapterNum = Number(ch.chapter_number || 1);
      this.populateChapterVoiceRateChoices(ch);
      document.getElementById("pwa-read-title").textContent = nfc(`Ch.${ch.chapter_number} · ${ch.book_title || ""}`);
      document.getElementById("pwa-read-heading").textContent = nfc(ch.chapter_title || `Chương ${ch.chapter_number}`);
      const body = document.getElementById("pwa-read-body");
      body.innerHTML = "";
      const paras = Array.isArray(ch.paragraphs) ? ch.paragraphs.map(nfc) : [];
      const headNorm = nfc(ch.chapter_title || "").trim().toLowerCase();
      if (paras.length > 1 && String(paras[0] || "").trim().toLowerCase() === headNorm) paras.shift();
      paras.forEach((line, idx) => {
        const p = document.createElement("p");
        p.dataset.pidx = String(idx);
        p.textContent = line;
        body.appendChild(p);
      });
      this.applyPwaHighlightsToProse();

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
        window.AkiV54Player?.syncBlurBgFromListenImg(unpacked.panels[0].image_url);
      }
      window.AkiV54Player?.exitPocketSession?.();
      window.AkiV54Player?.onChapterLoaded?.(ch);
      if (pBadge) {
        pBadge.hidden = unpacked.panels.length === 0;
        if (unpacked.panels.length) pBadge.textContent = `🖼 Tranh 1 / ${unpacked.panels.length}`;
      }
      const audio = document.getElementById("pwa-audio");
      if (unpacked.audioBlobUrl) {
        audio.src = unpacked.audioBlobUrl;
        audio.playbackRate = this.playbackRate;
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
        speaker_color: lt.speaker_color || "",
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
          m.children[0].className = lt.speaker_color ? "pwa-spk-pill" : "k-spk-char";
          if (lt.speaker_color) m.children[0].style.background = lt.speaker_color;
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

      document.getElementById("pwa-cinema-title").textContent = nfc(`Ch.${ch.chapter_number} · ${ch.chapter_title || ""}`);
      this.showPanel(0);
      this.syncListenPanel(0, Number(ch.duration_sec || 0), true);
    },

    startPwaWordLoop(audio) {
      this.stopPwaWordLoop();
      if (this.audioOnlyMode) return;
      if (!audio || !this._pwaWordTimings || !this._pwaWordTimings.length) return;
      const tick = () => {
        if (audio.paused || audio.ended || this.audioOnlyMode) return;
        const cur = Number(audio.currentTime || 0);
        window.AkiV54Player?.updateCinemaThreeLine?.(cur, false);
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
      const dimTag = p.dimension_tier ? ` · ${p.dimension_tier}` : "";
      document.getElementById("pwa-cinema-counter").textContent = `${this.activePanelIdx + 1} / ${arr.length}${dimTag}`;
      if (this.audioOnlyMode) {
        if (this._depthRenderer) this._depthRenderer.stop();
        return;
      }
      const imgEl = document.getElementById("pwa-cinema-img");
      const canvasEl = document.getElementById("pwa-cinema-depth-canvas");
      if (p.depth_url && canvasEl && window.V40DepthRenderer) {
        if (!this._depthRenderer) this._depthRenderer = new window.V40DepthRenderer(canvasEl);
        const dStr = Number(p.depth_strength || (p.dimension_tier === "3D" ? 1.2 : (p.dimension_tier === "2D" ? 0.35 : 0.85)));
        if (typeof this._depthRenderer.setStrength === "function") {
          this._depthRenderer.setStrength(dStr, p.dimension_tier || "2.5D", p);
        } else if ("strength" in this._depthRenderer) {
          this._depthRenderer.strength = 0.025 * Math.max(0.3, Math.min(1.4, dStr));
        }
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
      if (this.audioOnlyMode || !this.listenArtSync) return;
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
            window.AkiV54Player?.syncBlurBgFromListenImg(targetUrl);
            window.requestAnimationFrame(() => imgEl.classList.remove("is-fading"));
          }
        };
        pre.onerror = () => {
          imgEl.src = targetUrl;
          window.AkiV54Player?.syncBlurBgFromListenImg(targetUrl);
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
      window.AkiV54Player?.updateCinemaThreeLine?.(curSec, false);
      document.getElementById("pwa-voice-chip").textContent = lt.speaker ? nfc(`🎭 ${lt.speaker}`) : nfc(`🎙 ${lt.voice_name || "Piper Ngọc Ngạn"}`);
      this.syncActiveVoiceToRatingCard(lt);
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
      if (!this._lastCacheKey) { this.toast("Hãy mở một chương trước khi lưu offline."); return; }
      const opfsHit = await window.AkiZipReader.openFromOpfs(this._lastCacheKey, "");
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
      let szMedia = 0, szBooks = 0, szCodex = 0, szAudition = 0;
      box.innerHTML = "";
      for (const item of opfsList) {
        totalBytes += item.bytes;
        if (item.key.startsWith("book_")) szBooks += item.bytes;
        else if (item.key.includes("codex")) szCodex += item.bytes;
        else if (item.key.includes("audition")) szAudition += item.bytes;
        else szMedia += item.bytes;
        const row = document.createElement("div");
        row.className = "cached-row";
        const span = document.createElement("span");
        let friendly = item.key;
        const mCh = item.key.match(/ch_(\d+)/i);
        if (mCh) {
          let bTitle = this.activeBookTitle || "Xích Tâm Tuần Thiên";
          if (this.libraryIndex && Array.isArray(this.libraryIndex.books)) {
            const hitB = this.libraryIndex.books.find((b) => item.key.includes(String(b.book_id).slice(0, 12)));
            if (hitB && hitB.title) bTitle = hitB.title;
          }
          friendly = `${nfc(bTitle)} · Ch.${mCh[1]}`;
        } else if (item.key.startsWith("book_")) {
          friendly = `📚 Sách chữ toàn bộ (${nfc(this.activeBookTitle || "Xích Tâm Tuần Thiên")})`;
        }
        span.textContent = `${friendly} · ${(item.bytes / (1024 * 1024)).toFixed(1)} MB (${item.files} tệp OPFS)`;
        const btnWrap = document.createElement("div");
        btnWrap.style.cssText = "display:flex;gap:6px;flex-shrink:0";
        if (mCh && window.AkiZipReader && typeof window.AkiZipReader.isOpfsPinned === "function") {
          const isPinned = window.AkiZipReader.isOpfsPinned(item.key);
          const btnPin = document.createElement("button");
          btnPin.type = "button";
          btnPin.className = "btn btn-ghost btn-sm" + (isPinned ? " btn-pin-active" : "");
          btnPin.textContent = isPinned ? "📌 Đã ghim" : "📌 Ghim";
          btnPin.title = "Ghim để LRU không bao giờ tự dọn chương này";
          btnPin.addEventListener("click", async () => {
            window.AkiZipReader.setOpfsPinned(item.key, !window.AkiZipReader.isOpfsPinned(item.key));
            await this.refreshOfflineList();
          });
          btnWrap.appendChild(btnPin);
        }
        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "btn btn-ghost btn-sm";
        btnDel.textContent = "Xóa";
        btnDel.addEventListener("click", async () => {
          await window.AkiZipReader.deleteOpfsChapter(item.key);
          await this.refreshOfflineList();
          await this.renderLibraryCards();
        });
        btnWrap.appendChild(btnDel);
        row.append(span, btnWrap);
        box.appendChild(row);
      }
      // Measure CacheStorage bytes for Codex & Voice Audition too
      try {
        const cache = await caches.open(AKICHAP_CACHE);
        const keys = await cache.keys();
        for (const req of keys) {
          const u = req.url || "";
          const r = await cache.match(req);
          if (!r) continue;
          const b = (await r.clone().blob()).size;
          if (u.includes("codex")) szCodex += b;
          else if (u.includes("audition")) szAudition += b;
        }
      } catch (_) {}
      const fmtMb = (b) => b < 1024 * 1024 ? `${(b / 1024).toFixed(0)} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`;
      const elM = document.getElementById("opfs-sz-media");
      const elB = document.getElementById("opfs-sz-books");
      const elC = document.getElementById("opfs-sz-codex");
      const elA = document.getElementById("opfs-sz-audition");
      if (elM) elM.textContent = fmtMb(szMedia);
      if (elB) elB.textContent = fmtMb(szBooks);
      if (elC) elC.textContent = fmtMb(szCodex);
      if (elA) elA.textContent = fmtMb(szAudition);

      let quotaNote = "";
      try {
        if (navigator.storage && navigator.storage.estimate) {
          const est = await navigator.storage.estimate();
          if (est.quota) quotaNote = ` · Hạn mức: ${(est.quota / (1024 * 1024)).toFixed(0)} MB`;
        }
      } catch (_) {}
      const pTag = this._persistGranted ? " · Persistent: Bật" : " · Persistent: Best-effort";
      const lruMb = (window.AkiZipReader && typeof window.AkiZipReader.getOpfsBudgetMb === "function") ? window.AkiZipReader.getOpfsBudgetMb() : 1500;
      sum.textContent = `Đang lưu offline: ${opfsList.length} mục OPFS · ${(totalBytes / (1024 * 1024)).toFixed(1)} MB / LRU ${lruMb} MB${quotaNote}${pTag}`;
    },

    async pruneCompletedOpfsChapters(keepRecent) {
      const keepN = Math.max(1, Number(keepRecent || 3));
      const opfsList = await window.AkiZipReader.listOpfsChapters();
      const mediaItems = opfsList.filter((it) => /ch_(\d+)/i.test(it.key));
      if (mediaItems.length <= keepN) {
        this.toast(`Chỉ có ${mediaItems.length} chương media OPFS — không cần dọn.`);
        return;
      }
      // Keep the highest/most recent N chapters + currently active chapter
      const activeKey = this._lastCacheKey ? window.AkiZipReader.sanitizeKey(this._lastCacheKey) : "";
      mediaItems.sort((a, b) => {
        const na = parseInt((a.key.match(/ch_(\d+)/i) || [0, 0])[1], 10);
        const nb = parseInt((b.key.match(/ch_(\d+)/i) || [0, 0])[1], 10);
        return nb - na;
      });
      let removed = 0;
      let freedBytes = 0;
      for (let i = keepN; i < mediaItems.length; i++) {
        if (activeKey && mediaItems[i].key === activeKey) continue;
        await window.AkiZipReader.deleteOpfsChapter(mediaItems[i].key);
        removed++;
        freedBytes += mediaItems[i].bytes;
      }
      this.toast(`🧹 Đã dọn ${removed} chương cũ (giải phóng ${(freedBytes / (1024 * 1024)).toFixed(1)} MB, giữ ${keepN} chương gần nhất)!`);
      await this.refreshOfflineList();
      await this.renderLibraryCards();
    },

    async runCacheHealthCheck() {
      const opfsList = await window.AkiZipReader.listOpfsChapters();
      this.toast(`🩺 OPFS Health: ${opfsList.length} gói đang lưu an toàn (có kiểm tra pack_sha256).`);
    },

    updatePrefetchBadge(readyCount, targetCount, downloadingChNum) {
      const b1 = document.getElementById("pwa-listen-prefetch-badge");
      const b2 = document.getElementById("pwa-cinema-prefetch-badge");
      const show = targetCount > 0;
      let txt = "";
      if (show) {
        if (downloadingChNum) {
          txt = `⏳ Tải sẵn ${readyCount}/${targetCount} (Ch.${downloadingChNum}…)`;
        } else if (readyCount >= targetCount) {
          txt = `⚡ Sẵn sàng ${readyCount}/${targetCount} chương kế`;
        } else {
          txt = `✈ Offline ${readyCount}/${targetCount} chương kế`;
        }
      }
      [b1, b2].forEach((el) => {
        if (!el) return;
        el.hidden = !show;
        if (show) el.textContent = txt;
      });
    },

    // V51.2 Rolling 5-Chapter Auto-Prefetch Engine (Low-RAM Sequential OPFS + Pre-Buffered Immediate Next)
    async prefetchNextChapters(aheadCount) {
      if (!this.activeChapterMeta || !this.libraryIndex) return;
      const b = (this.libraryIndex.books || []).find((x) => x.book_id === this.activeChapterMeta.book_id);
      if (!b || !Array.isArray(b.chapters)) return;
      const curNum = Number(this.activeChapterMeta.chapter.chapter_number);
      const count = Math.max(1, Math.min(8, Number(aheadCount || 5)));
      const idx = b.chapters.findIndex((c) => Number(c.chapter_number) === curNum);
      const targets = idx >= 0
        ? b.chapters.slice(idx + 1, idx + 1 + count)
        : b.chapters.filter((c) => Number(c.chapter_number) > curNum).slice(0, count);
      if (!targets.length) {
        this.updatePrefetchBadge(0, 0, 0);
        return;
      }

      const runToken = (this._prefetchRunSeq || 0) + 1;
      this._prefetchRunSeq = runToken;
      const opfsList = await window.AkiZipReader.listOpfsChapters().catch(() => []);
      const opfsMap = new Map(opfsList.map((x) => [x.key, x]));

      let ready = 0;
      const isAlreadyCached = (ch) => {
        const key = `./_offline/${b.book_id}/ch_${ch.chapter_number}.akichap`;
        const sk = window.AkiZipReader.sanitizeKey(key);
        const hit = opfsMap.get(sk);
        if (!hit) return false;
        if (ch.sha256 && hit.pack_sha256 && hit.pack_sha256 !== String(ch.sha256)) return false;
        return true;
      };
      targets.forEach((ch) => { if (isAlreadyCached(ch)) ready++; });
      this.updatePrefetchBadge(ready, targets.length, 0);

      for (let i = 0; i < targets.length; i++) {
        if (this._prefetchRunSeq !== runToken) return;
        const ch = targets[i];
        const key = `./_offline/${b.book_id}/ch_${ch.chapter_number}.akichap`;
        const already = isAlreadyCached(ch);
        try {
          if (i === 0) {
            // Immediate next chapter: keep pre-unpacked in RAM so audio.onended swaps in < 30ms!
            const hasPre = this._prebufferedNext && this._prebufferedNext.bookId === b.book_id && Number(this._prebufferedNext.chNum) === Number(ch.chapter_number);
            if (!hasPre) {
              if (!already) this.updatePrefetchBadge(ready, targets.length, ch.chapter_number);
              let unpacked = await window.AkiZipReader.openFromOpfs(key, String(ch.sha256 || ""));
              if (!unpacked && !this.hasValidDriveToken()) {
                unpacked = await window.AkiZipReader.openFromOpfs(key, "");
              }
              if (!unpacked && (this.hasValidDriveToken() || isLocalDebugOrigin())) {
                const res = await this.fetchAkiChapResponse(b, ch);
                unpacked = res && res.unpacked;
                if (unpacked && !already) ready++;
              }
              if (this._prefetchRunSeq !== runToken) {
                if (unpacked) { try { unpacked.revokeAll(); } catch (_) {} }
                return;
              }
              if (unpacked) {
                if (this._prebufferedNext && this._prebufferedNext.unpacked) {
                  try { this._prebufferedNext.unpacked.revokeAll(); } catch (_) {}
                }
                this._prebufferedNext = { bookId: b.book_id, chNum: Number(ch.chapter_number), cacheKey: key, unpacked };
                this._preloadedKey = key;
              }
            }
          } else if (!already && (this.hasValidDriveToken() || isLocalDebugOrigin())) {
            // Chapters +2..+5: stream sequentially into OPFS, then IMMEDIATELY revoke Blob URLs to keep iPhone RAM tiny!
            this.updatePrefetchBadge(ready, targets.length, ch.chapter_number);
            const res = await this.fetchAkiChapResponse(b, ch);
            if (res && res.unpacked) {
              try { res.unpacked.revokeAll(); } catch (_) {}
              ready++;
            }
          }
        } catch (_) {}
        if (this._prefetchRunSeq !== runToken) return;
        this.updatePrefetchBadge(ready, targets.length, 0);
      }
      this.refreshOfflineList().catch(() => {});
    },

    async maybePreloadNextChapter() {
      return await this.prefetchNextChapters(5);
    },

    // ==================== V45.0 VOICE AUDITION ARENA (TOP 60-100 VOICE FORGE ON IPHONE & TABLET) ====================
    async loadVoiceAuditionArena(forceRemote) {
      const sumEl = document.getElementById("pwa-audition-summary");
      const listEl = document.getElementById("pwa-audition-list");
      if (!listEl) return;
      const cache = await caches.open(AKICHAP_CACHE);
      const cacheKey = "./_offline/voice_audition_manifest.json";
      let manifest = null;

      if (!forceRemote) {
        try {
          const hit = await cache.match(cacheKey);
          if (hit) manifest = await hit.json();
        } catch (_) {}
      }

      if (!manifest || forceRemote) {
        if (this.hasValidDriveToken()) {
          try {
            if (sumEl) sumEl.textContent = "☁ Đang tải danh sách Phòng Tuyển Giọng từ Google Drive 5TB…";
            const f = await this.findDriveFileByName("audition_manifest.json");
            if (f && f.id) {
              const resp = await this.driveFetch(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`);
              if (resp.ok) {
                manifest = await resp.json();
                await cache.put(cacheKey, new Response(JSON.stringify(manifest), { headers: { "Content-Type": "application/json" } }));
              }
            }
          } catch (err) {
            if (sumEl) sumEl.textContent = `⚠ Không tải được từ Drive (${err.message}) — dùng bản cache nếu có.`;
          }
        }
      }

      this._auditionManifest = manifest;
      if (!manifest || !Array.isArray(manifest.voices) || !manifest.voices.length) {
        if (sumEl) sumEl.textContent = this.hasValidDriveToken()
          ? "Chưa thấy audition_manifest.json trên Drive — hãy chạy Sync-Drive-5TB.bat trên PC để đẩy gói Voice Audition."
          : "Kết nối Google Drive 1 lần để nạp Top 60–100 giọng Voice Forge Tier S & A (chỉ ~4–6 MB, sau đó nghe offline mượt).";
        listEl.innerHTML = `<div class="muted" style="padding:12px">Chưa có dữ liệu Phòng Tuyển Giọng trong máy.</div>`;
        return;
      }
      if (sumEl) {
        const cb = manifest.counts_by_engine || {};
        const vRatings = (this.progressDoc && this.progressDoc.voice_ratings) || {};
        const ratedN = manifest.voices.filter((x) => {
          const r = vRatings[x.group_id];
          return r && (r.user_score_100 !== undefined && r.user_score_100 !== null);
        }).length;
        sumEl.textContent = `✓ Toàn kho ${manifest.voices.length} giọng (Piper ${cb.piper || 1} · VieNeu ${cb.vieneu || 0} · Voice Forge ${cb.voiceforge || manifest.voices.length}) · Đã chấm ${ratedN}/${manifest.voices.length} · Sync V3 về PC!`;
      }
      this.renderVoiceAuditionArena();
    },

    renderVoiceAuditionArena() {
      const listEl = document.getElementById("pwa-audition-list");
      const m = this._auditionManifest;
      if (!listEl || !m || !Array.isArray(m.voices)) return;
      const statusTab = this._audStatusFilter || "unrated";
      const pageLimit = this._audPageLimit || 60;
      const q = (document.getElementById("pwa-aud-search")?.value || "").trim().toLowerCase();
      const source = document.getElementById("pwa-aud-source")?.value || "all";
      const tier = document.getElementById("pwa-aud-tier")?.value || "all";
      const gender = document.getElementById("pwa-aud-gender")?.value || "all";
      const accent = document.getElementById("pwa-aud-accent")?.value || "all";
      const sortMode = document.getElementById("pwa-aud-sort")?.value || "unrated_first";

      const vRatings = (this.progressDoc && this.progressDoc.voice_ratings) || {};
      const isRatedFn = (v) => {
        const r = vRatings[v.group_id];
        return Boolean(r && r.user_score_100 !== undefined && r.user_score_100 !== null);
      };

      // Update live counts for Chưa chấm / Đã chấm / Tất cả tabs!
      let totalRated = 0;
      m.voices.forEach((v) => { if (isRatedFn(v)) totalRated++; });
      const totalUnrated = m.voices.length - totalRated;
      const bUn = document.getElementById("btn-aud-tab-unrated");
      const bRa = document.getElementById("btn-aud-tab-rated");
      const bAl = document.getElementById("btn-aud-tab-all");
      if (bUn) bUn.textContent = `📋 Chưa chấm (${totalUnrated})`;
      if (bRa) bRa.textContent = `✅ Đã chấm (${totalRated})`;
      if (bAl) bAl.textContent = `📚 Tất cả (${m.voices.length})`;

      const filtered = m.voices.filter((v) => {
        const rated = isRatedFn(v);
        if (statusTab === "unrated" && rated) return false;
        if (statusTab === "rated" && !rated) return false;
        const eng = v.engine_source || "voiceforge";
        if (source !== "all" && eng !== source) return false;
        const cur = vRatings[v.group_id] || {};
        const effG = cur.user_gender || v.verified_gender || (v.gender === "nu" ? "female" : "male");
        if (tier === "conflict") {
          if (!(v.gender_conflict && !cur.user_gender)) return false;
        } else if (tier !== "all" && v.tier !== tier) {
          return false;
        }
        if (gender === "nam" && effG !== "male") return false;
        if (gender === "nu" && effG !== "female") return false;
        if (accent !== "all" && v.accent !== accent) return false;
        if (q) {
          const hay = `${v.display_name} ${v.engine_label || ""} ${v.engine_source || ""} ${cur.user_alias || ""} ${cur.user_comment || ""} ${v.review_note || ""} ${v.recommended_roles || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      filtered.sort((a, b) => {
        const ra = vRatings[a.group_id] || {};
        const rb = vRatings[b.group_id] || {};
        const sa = ra.user_score_100 != null ? Number(ra.user_score_100) : Math.round(Number(a.score_total || 8) * 10);
        const sb = rb.user_score_100 != null ? Number(rb.user_score_100) : Math.round(Number(b.score_total || 8) * 10);
        const spA = Number(a.avg_render_sec_per_line || 2.5);
        const spB = Number(b.avg_render_sec_per_line || 2.5);
        if (sortMode === "speed_fast") return spA - spB || sb - sa;
        if (sortMode === "score_desc") return sb - sa || spA - spB;
        if (sortMode === "name_asc") return String(a.display_name || "").localeCompare(String(b.display_name || ""), "vi");
        // Default: Piper & VieNeu presets first when unrated, then score desc + speed tie-breaker!
        const rankEng = (v) => (v.engine_source === "piper" ? 0 : (v.engine_source === "vieneu" ? 1 : 2));
        if (statusTab === "unrated" && source === "all") {
          const re = rankEng(a) - rankEng(b);
          if (re !== 0) return re;
        }
        if (Math.abs(sb - sa) <= 2) return spA - spB;
        return sb - sa;
      });

      listEl.innerHTML = "";
      if (!filtered.length) {
        listEl.innerHTML = `<div class="muted" style="padding:12px">${statusTab === "rated" ? "Chưa có giọng nào được chấm trong bộ lọc này — chuyển sang tab 📋 Chưa chấm để bắt đầu!" : "🎉 Không còn giọng nào khớp bộ lọc này!"}</div>`;
        return;
      }

      filtered.slice(0, pageLimit).forEach((v) => {
        const cur = vRatings[v.group_id] || {};
        const sys100 = Math.round(Number(v.score_total || 8.0) * 10);
        const cur100 = (cur.user_score_100 !== undefined && cur.user_score_100 !== null)
          ? Number(cur.user_score_100)
          : (cur.score ? Math.round(Number(cur.score) * 10) : sys100);
        const isUserRated = cur.user_score_100 !== undefined && cur.user_score_100 !== null;
        const card = document.createElement("div");
        card.className = "pwa-aud-card" + (v.tier === "Tier S" || v.tier === "Tier S+" ? " is-tier-s" : "");
        const cerPct = v.clone_cer_vi != null ? `${Math.round(Number(v.clone_cer_vi) * 1000) / 10}%` : "—";
        const engBadge = v.engine_label || (v.engine_source === "piper" ? "🚀 Piper" : (v.engine_source === "vieneu" ? "⚡ VieNeu" : "🎙 Voice Forge"));
        const secStr = v.avg_render_sec_per_line != null ? `${Number(v.avg_render_sec_per_line).toFixed(2)}s/câu` : "—";
        const rtfStr = v.rtf != null ? `RTF ${Number(v.rtf).toFixed(2)}×` : "";
        const spdLbl = v.speed_label || "";
        const tagsPreview = [
          ...(cur.age_bands || []),
          ...(cur.suitable_archetypes || []),
          ...(cur.voice_colors || [])
        ].slice(0, 5).join(" · ");
        card.innerHTML = `
          <div class="pwa-aud-head">
            <div>
              <strong>${nfc(cur.user_alias || v.display_name)}</strong>
              <div class="muted" style="font-size:12px">${nfc(engBadge)} · ${(cur.user_gender || v.verified_gender || (v.gender === "nu" ? "female" : "male")) === "female" ? "♀ Nữ" : "♂ Nam"} · ${nfc(v.accent_label || "Trung tính")}</div>
              ${tagsPreview ? `<div style="font-size:11.5px;color:#6ee7b7;margin-top:2px">🏷 ${nfc(tagsPreview)}</div>` : `<div class="muted" style="font-size:11.5px">${nfc(v.recommended_roles || "Đa vai")}</div>`}
            </div>
            <span class="pwa-aud-badge ${v.tier === "Tier A" ? "tier-a" : ""}">${nfc(v.tier)} · ${isUserRated ? ("✓ Bạn " + cur100 + "đ") : ("HT " + sys100 + "đ")}</span>
          </div>
          <div class="pwa-aud-meta">
            <span style="color:#6ee7b7;font-weight:700">${nfc(spdLbl || "⏱")} ${secStr} ${rtfStr}</span>
            <span>SNR: ${v.snr_db || 0} dB</span>
            <span>F0: ${v.pitch_f0_hz || 0} Hz</span>
            <span>CER: ${cerPct}</span>
          </div>
          <p class="pwa-aud-review">${nfc(cur.user_comment || v.review_note || "")}</p>
          <div class="pwa-aud-btns">
            ${v.ref_file_id || v.ref_m4a_name ? `<button type="button" class="btn btn-secondary btn-sm" data-aud-play="ref">▶ Nghe mẫu</button>` : ""}
            ${v.clone_file_id || v.clone_m4a_name ? `<button type="button" class="btn btn-primary btn-sm" data-aud-play="clone">🎙 Bản Clone</button>` : ""}
            <button type="button" class="btn btn-accent btn-sm" data-aud-detail>🎭 22 vai · 5 tuổi · 20 màu</button>
            <button type="button" class="btn btn-ghost btn-sm ${cur.is_top ? "is-active" : ""}" data-aud-top>${cur.is_top ? "★ Top" : "☆ Top"}</button>
            <button type="button" class="btn btn-ghost btn-sm ${cur.is_hidden ? "is-active" : ""}" data-aud-bad>${cur.is_hidden ? "🚫 Đã loại" : "🚫 Loại"}</button>
          </div>
          <div class="pwa-aud-rate-row">
            <strong class="aud-score-lbl">${cur100} / 100đ</strong>
            <input type="range" min="0" max="100" step="1" value="${cur100}" aria-label="Chấm điểm giọng 0 đến 100">
            <button type="button" class="btn btn-accent btn-sm" data-aud-save>✓ Lưu Sync V3</button>
          </div>
        `;
        const slider = card.querySelector('input[type="range"]');
        const lbl = card.querySelector(".aud-score-lbl");
        slider.addEventListener("input", () => { lbl.textContent = `${Number(slider.value)} / 100đ`; });
        card.querySelector("[data-aud-detail]")?.addEventListener("click", () => {
          if (window.AkiV54VoiceRating && typeof window.AkiV54VoiceRating.openForVoice === "function") {
            window.AkiV54VoiceRating.openForVoice(v);
          }
        });

        const btnTop = card.querySelector("[data-aud-top]");
        const btnBad = card.querySelector("[data-aud-bad]");
        let stTop = Boolean(cur.is_top);
        let stBad = Boolean(cur.is_hidden);
        btnTop.addEventListener("click", () => {
          stTop = !stTop;
          if (stTop) stBad = false;
          btnTop.classList.toggle("is-active", stTop); btnTop.textContent = stTop ? "★ Top" : "☆ Top";
          btnBad.classList.toggle("is-active", stBad); btnBad.textContent = stBad ? "🚫 Đã loại" : "🚫 Loại";
        });
        btnBad.addEventListener("click", () => {
          stBad = !stBad;
          if (stBad) stTop = false;
          btnBad.classList.toggle("is-active", stBad); btnBad.textContent = stBad ? "🚫 Đã loại" : "🚫 Loại";
          btnTop.classList.toggle("is-active", stTop); btnTop.textContent = stTop ? "★ Top" : "☆ Top";
        });

        card.querySelector("[data-aud-save]").addEventListener("click", () => {
          const score100 = Math.max(0, Math.min(100, parseInt(slider.value, 10) || 0));
          this.progressDoc.voice_ratings = this.progressDoc.voice_ratings || {};
          this.progressDoc.voice_ratings[v.group_id] = {
            ...cur,
            voice_id: v.group_id,
            display_name: nfc(v.display_name),
            engine_source: v.engine_source || "voiceforge",
            avg_render_sec_per_line: v.avg_render_sec_per_line || null,
            score: score100 / 10.0,
            user_score_100: score100,
            is_top: stTop,
            is_hidden: stBad,
            tags: stTop ? ["top_audition"] : (stBad ? ["rejected_audition"] : (cur.tags || [])),
            note: cur.user_comment || cur.note || `Tuyển giọng PWA (${v.tier})`,
            device_name: this.cfg.deviceName || detectDefaultDeviceName(),
            updated_at: new Date().toISOString()
          };
          this.saveLocalProgress();
          this.syncProgress("voice_audition_rating");
          this.toast(`✓ Đã lưu "${nfc(v.display_name)}": ${score100}/100đ ${score100 >= 80 ? "(Ưu tiên dùng)" : "(HT tự chọn)"} · Sync V3!`);
          this.renderVoiceAuditionArena();
        });

        card.querySelectorAll("[data-aud-play]").forEach((pBtn) => {
          pBtn.addEventListener("click", () => this.playAuditionClip(v, pBtn.dataset.audPlay));
        });

        listEl.appendChild(card);
      });

      if (filtered.length > pageLimit) {
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "btn btn-secondary full";
        moreBtn.style.marginTop = "10px";
        moreBtn.textContent = `⬇ Hiển thị thêm +60 giọng (đang hiện ${pageLimit} / ${filtered.length} giọng)`;
        moreBtn.addEventListener("click", () => {
          this._audPageLimit = pageLimit + 60;
          this.renderVoiceAuditionArena();
        });
        listEl.appendChild(moreBtn);
      }
    },

    async playAuditionClip(v, kind) {
      const audioEl = document.getElementById("pwa-audition-audio");
      if (!audioEl) return;
      const fname = kind === "clone" ? v.clone_m4a_name : v.ref_m4a_name;
      const fid = kind === "clone" ? v.clone_file_id : v.ref_file_id;
      const directUrl = kind === "clone" ? v.clone_url : v.ref_url;
      if (!fname && !fid && !directUrl) {
        this.toast("Giọng này chưa có tệp nghe thử .m4a.");
        return;
      }
      const cache = await caches.open(AKICHAP_CACHE);
      const cacheKey = `./_offline/audition/${encodeURIComponent(fname || fid)}`;
      try {
        let resp = await cache.match(cacheKey);
        if (!resp) {
          const url = directUrl || (fid ? `${this.cfg.apiBase}/drive/v3/files/${encodeURIComponent(fid)}?alt=media` : "");
          if (!url) { this.toast("Cần đồng bộ Drive để lấy file mẫu."); return; }
          if (url.startsWith("https://www.googleapis.com") && !this.hasValidDriveToken()) {
            this.toast("🔒 Bấm Kết nối Google Drive để tải mẫu nghe thử lần đầu (sau đó phát offline).");
            this.connectGoogleDrive();
            return;
          }
          const headers = this.accessToken ? { Authorization: "Bearer " + this.accessToken } : {};
          const netResp = await fetch(url, { headers });
          if (!netResp.ok) throw new Error(await this.formatDriveHttpError(netResp, "Tải mẫu giọng"));
          await cache.put(cacheKey, netResp.clone());
          resp = netResp;
        }
        const blob = await resp.blob();
        if (this._auditionBlobUrl) { try { URL.revokeObjectURL(this._auditionBlobUrl); } catch (_) {} }
        this._auditionBlobUrl = URL.createObjectURL(blob);
        audioEl.src = this._auditionBlobUrl;
        await audioEl.play();
        this.toast(`▶ ${kind === "clone" ? "Bản Clone" : "WAV gốc"}: ${nfc(v.display_name)}`);
      } catch (err) {
        this.toast(`Lỗi phát mẫu giọng: ${err.message}`);
      }
    },

    // V43.0 iOS WebKit Safe Audio:
    // Pure <audio> path by default! AudioContext is NEVER attached when EQ === "standard" && Ambient === "off".
    initPwaWebAudioDSP() {
      const audio = document.getElementById("pwa-audio");
      const eqSel = document.getElementById("pwa-eq");
      const ambSel = document.getElementById("pwa-ambient");
      if (!audio || !eqSel || !ambSel) return;
      const dsp = {
        ctx: null, src: null, low: null, mid: null, high: null, comp: null, analyser: null,
        ambGain: null, ambNodes: [], duckTimer: null, ready: false, isBypassed: true
      };
      this._dsp = dsp;
      const ensure = () => {
        if (dsp.ready) {
          dsp.isBypassed = false;
          if (dsp.ctx && dsp.ctx.state === "suspended") dsp.ctx.resume().catch(() => {});
          return true;
        }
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
          dsp.isBypassed = false;
          return true;
        } catch (_) { return false; }
      };
      eqSel.addEventListener("change", () => {
        const p = eqSel.value;
        // Bypass AudioContext completely when user stays on standard + ambient off!
        if (p === "standard" && ambSel.value === "off" && !dsp.ready) {
          dsp.isBypassed = true;
          return;
        }
        if (!ensure()) return;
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
        if (mode === "off") {
          if (dsp.ambGain && dsp.ctx) dsp.ambGain.gain.setTargetAtTime(0, dsp.ctx.currentTime, 0.15);
          return;
        }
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
            dsp.ambGain.gain.setTargetAtTime(speaking ? duck : base, dsp.ctx.currentTime, speaking ? 0.04 : 0.22);
          }
        }, 60);
      });
    },

    getCodexMaxChapter(bid) {
      const saved = this.progressDoc.books && this.progressDoc.books[bid];
      // V44.0: Separate active_read_chapter from furthest_chapter!
      const activeLimit = Number(this.activeReadChapterNum || 0) ||
        Number(saved && saved.read_chapter || 0) ||
        Number(this.activeChapterMeta && this.activeChapterMeta.chapter && this.activeChapterMeta.chapter.chapter_number || 0) ||
        1;
      if (this._codexSpoilerOptIn) {
        return this._codexCustomMaxCh > 0 ? this._codexCustomMaxCh : 999999;
      }
      if (this._codexCustomMaxCh > 0) {
        return Math.min(this._codexCustomMaxCh, activeLimit);
      }
      return activeLimit;
    },

    getEffectivePortrait(bid, c) {
      const cust = this.progressDoc.books && this.progressDoc.books[bid] && this.progressDoc.books[bid].custom_avatars && this.progressDoc.books[bid].custom_avatars[c.id];
      if (cust && cust.data_uri) return cust.data_uri;
      return c.portrait_data_uri || monogramUri(c.name, c.gender);
    },

    async loadPwaCodex(silent, forceRemote) {
      const pill = document.getElementById("pwa-codex-pill");
      const books = (this.libraryIndex && this.libraryIndex.books) || [];
      const bid = this.getActiveBookId();
      const book = books.find((b) => b.book_id === bid) || books[0] || null;
      const cacheKey = `./_offline/${bid}/codex_bundle.json`;

      let doc = (!forceRemote && this._codexBundle && this._codexBundle.book_id === bid) ? this._codexBundle : null;
      if (!doc && !forceRemote && "caches" in window) {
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
        if (!silent && pill) pill.textContent = "Chưa có codex_bundle.json — bấm 🔄 Đồng bộ để tự đăng nhập Drive & tải Bách khoa.";
        return null;
      }
      this._codexBundle = doc;
      if (!silent) this.renderPwaCodex();
      return doc;
    },

    renderPwaCodex() {
      const doc = this._codexBundle;
      if (!doc) return;
      const bid = doc.book_id || this.getActiveBookId();
      const rawMax = this.getCodexMaxChapter(bid);
      const totalCh = Math.max(1, Number(doc.total_chapters_known || doc.total_chapters_scanned || 1));
      const maxCh = Math.min(totalCh, Math.max(1, rawMax));
      const savedP = this.progressDoc.books && this.progressDoc.books[bid];
      const activeLimit = Number(this.activeReadChapterNum || 0) || Number(savedP && savedP.read_chapter || 0) || 1;
      const capMax = this._codexSpoilerOptIn ? totalCh : Math.max(1, activeLimit);
      const pInp = document.getElementById("pwa-codex-ch-input");
      const pRng = document.getElementById("pwa-codex-ch-range");
      const pTot = document.getElementById("pwa-codex-ch-total");
      if (pTot) pTot.textContent = String(totalCh);
      if (pInp) { pInp.max = String(capMax); pInp.value = String(Math.min(totalCh, maxCh)); }
      if (pRng) { pRng.max = String(capMax); pRng.value = String(Math.min(capMax, maxCh)); }

      const q = (document.getElementById("pwa-codex-search")?.value || "").trim().toLowerCase();

      const visChars = (doc.characters || [])
        .filter((c) => Number(c.unlock_chapter || 1) <= maxCh)
        .map((c) => resolveCharacterMilestone(c, maxCh));
      const hiddenCnt = (doc.characters || []).length - visChars.length;
      const pill = document.getElementById("pwa-codex-pill");
      if (pill) {
        pill.textContent = this._codexSpoilerOptIn
          ? `⚠ Đang xem toàn bộ Bách khoa (${visChars.length} nhân vật · đã mở spoiler theo yêu cầu)`
          : `🔒 Chống spoiler nghiêm ngặt ≤ Ch.${maxCh} · ${visChars.length} nhân vật (ẩn ${hiddenCnt} mục tương lai) · Có dẫn chứng chương`;
      }

      // 1. Characters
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
          im.src = this.getEffectivePortrait(bid, c);
          const info = document.createElement("div");
          const nm = document.createElement("strong");
          nm.textContent = nfc(c.name);
          const sub = document.createElement("div");
          sub.className = "muted";
          // V44.0 Strict Role/Tier Deduplication: NEVER repeat "Nhân vật chính" twice!
          const rLow = nfc(c.role || "").toLowerCase();
          const tLow = nfc(c.tier_label || "").toLowerCase();
          const tierPart = (c.tier_label && tLow && !rLow.includes(tLow) && !tLow.includes(rLow)) ? ` · ${c.tier_label}` : "";
          sub.textContent = nfc(`${c.role || ""}${tierPart}${c.realm ? " · " + c.realm : ""}`);
          info.append(nm, sub);
          hd.append(im, info);
          const bio = document.createElement("div");
          bio.textContent = nfc(c.bio || "");
          card.append(hd, bio);
          if (c.source_chapter) {
            const evTag = document.createElement("div");
            evTag.className = "muted";
            evTag.style.fontSize = "11px";
            evTag.style.marginTop = "4px";
            evTag.textContent = `📖 Dẫn chứng Ch.${c.source_chapter} · ${c.confidence === "inferred" ? "≈ Suy luận" : "✓ Nguyên tác"}`;
            card.appendChild(evTag);
          }
          card.addEventListener("click", () => this.openPwaCharacterModal(c, visChars, doc.relationships || [], maxCh));
          grid.appendChild(card);
        });
      }

      // 2. Relationship SVG with Center-Node Selector, Edge Labels & Evidence Box
      const selCenter = document.getElementById("pwa-codex-center-select");
      const rBox = document.getElementById("pwa-codex-rel-graph");
      const evBox = document.getElementById("pwa-codex-edge-evidence");
      if (rBox) {
        const visSet = new Set(visChars.map((c) => c.id));
        const byId = new Map(visChars.map((c) => [c.id, c]));
        const allVisRels = (doc.relationships || []).filter((r) => Number(r.unlock_chapter || 1) <= maxCh && visSet.has(r.source) && visSet.has(r.target));
        const connectedIds = Array.from(new Set(allVisRels.flatMap((r) => [r.source, r.target])));

        if (selCenter && connectedIds.length) {
          if (!this._codexCenterId || !connectedIds.includes(this._codexCenterId)) this._codexCenterId = connectedIds[0];
          selCenter.innerHTML = "";
          connectedIds.forEach((cid) => {
            const opt = document.createElement("option");
            opt.value = cid;
            opt.textContent = `Tâm: ${nfc(byId.get(cid)?.name || cid)}`;
            if (cid === this._codexCenterId) opt.selected = true;
            selCenter.appendChild(opt);
          });
        }

        const centerId = this._codexCenterId || connectedIds[0];
        const centerRels = allVisRels.filter((r) => r.source === centerId || r.target === centerId);
        const ids = centerId ? [centerId, ...Array.from(new Set(centerRels.map((r) => r.source === centerId ? r.target : r.source)))] : [];
        rBox.innerHTML = "";
        if (ids.length >= 2) {
          const leg = document.createElement("div");
          leg.className = "pwa-rel-legend";
          leg.innerHTML = `<span><i class="pwa-rel-dot" style="background:#34d399"></i>Đồng minh</span><span><i class="pwa-rel-dot" style="background:#e5b869"></i>Gia tộc/Sư đồ</span><span><i class="pwa-rel-dot" style="background:#f87171"></i>Đối địch</span><span><i class="pwa-rel-dot" style="background:#c084fc"></i>Phức tạp</span>`;
          rBox.appendChild(leg);

          const W = 760, H = 400, cx = W / 2, cy = H / 2;
          const ns = "http://www.w3.org/2000/svg";
          const svg = document.createElementNS(ns, "svg");
          svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
          const pos = new Map();
          const angMap = new Map();
          pos.set(ids[0], { x: cx, y: cy });
          ids.slice(1).forEach((id, i) => {
            const ang = (2 * Math.PI * i) / (ids.length - 1) - Math.PI / 2;
            angMap.set(id, ang);
            pos.set(id, { x: cx + Math.cos(ang) * 255, y: cy + Math.sin(ang) * 136 });
          });

          const defs = document.createElementNS(ns, "defs");
          ids.forEach((id, i) => {
            const p = pos.get(id);
            const r = i === 0 ? 26 : 20;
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
          centerRels.forEach((r) => {
            const a = pos.get(r.source), b = pos.get(r.target);
            if (!a || !b) return;
            const col = eCol[r.type] || "#94a3b8";
            const gEdge = document.createElementNS(ns, "g");
            gEdge.style.cursor = "pointer";
            const ln = document.createElementNS(ns, "line");
            ln.setAttribute("x1", a.x); ln.setAttribute("y1", a.y); ln.setAttribute("x2", b.x); ln.setAttribute("y2", b.y);
            ln.setAttribute("stroke", col); ln.setAttribute("stroke-width", "2.1"); ln.setAttribute("stroke-opacity", "0.82");
            gEdge.appendChild(ln);

            // Edge label at 56% from center so it never collides with node avatars
            const lx = a.x + (b.x - a.x) * 0.56;
            const ly = a.y + (b.y - a.y) * 0.56;
            const lbl = nfc(r.label || "").slice(0, 18);
            const lw = Math.max(44, lbl.length * 5.2 + 10);
            const bg = document.createElementNS(ns, "rect");
            bg.setAttribute("x", String(lx - lw / 2)); bg.setAttribute("y", String(ly - 8));
            bg.setAttribute("width", String(lw)); bg.setAttribute("height", "14"); bg.setAttribute("rx", "4");
            bg.setAttribute("fill", "#0b111d"); bg.setAttribute("fill-opacity", "0.88");
            const tx = document.createElementNS(ns, "text");
            tx.setAttribute("x", String(lx)); tx.setAttribute("y", String(ly + 2));
            tx.setAttribute("text-anchor", "middle"); tx.setAttribute("fill", col); tx.setAttribute("font-size", "8.6");
            tx.textContent = lbl;
            gEdge.append(bg, tx);
            gEdge.addEventListener("click", () => {
              if (!evBox) return;
              evBox.hidden = false;
              const sName = byId.get(r.source)?.name || r.source;
              const tName = byId.get(r.target)?.name || r.target;
              evBox.textContent = nfc(`🔗 ${sName} ↔ ${tName} (${r.label}) · 📖 Dẫn chứng Ch.${r.source_chapter || r.unlock_chapter || 1}: "${r.evidence_quote || "Quan hệ được xác lập theo nguyên tác."}"`);
            });
            edgeG.appendChild(gEdge);
          });

          ids.forEach((id, i) => {
            const p = pos.get(id);
            const ch = byId.get(id);
            const isC = i === 0;
            const r = isC ? 26 : 20;
            const g = document.createElementNS(ns, "g");
            g.style.cursor = "pointer";
            const c = document.createElementNS(ns, "circle");
            c.setAttribute("cx", p.x); c.setAttribute("cy", p.y); c.setAttribute("r", String(r));
            c.setAttribute("fill", isC ? "#2a2214" : "#182336"); c.setAttribute("stroke", "#e5b869"); c.setAttribute("stroke-width", isC ? "2.6" : "1.8");
            const im = document.createElementNS(ns, "image");
            im.setAttribute("href", this.getEffectivePortrait(bid, ch || { id, name: id }));
            im.setAttribute("x", String(p.x - r + 2)); im.setAttribute("y", String(p.y - r + 2));
            im.setAttribute("width", String((r - 2) * 2)); im.setAttribute("height", String((r - 2) * 2));
            im.setAttribute("preserveAspectRatio", "xMidYMid slice");
            im.setAttribute("clip-path", `url(#pwa-rel-clip-${i})`);

            const nm = nfc(ch?.name || id);
            const nameW = Math.max(70, nm.length * 6.4 + 14);
            let nx = p.x, ny = p.y + r + 16;
            if (!isC) {
              const ang = angMap.get(id) || 0;
              if (Math.sin(ang) < -0.5) ny = p.y - r - 10;
              else if (Math.sin(ang) > 0.5) ny = p.y + r + 18;
              else { nx = p.x + (Math.cos(ang) >= 0 ? (r + nameW / 2 + 8) : -(r + nameW / 2 + 8)); ny = p.y + 4; }
              nx = Math.max(nameW / 2 + 6, Math.min(W - nameW / 2 - 6, nx));
              ny = Math.max(16, Math.min(H - 10, ny));
            }
            const pill = document.createElementNS(ns, "rect");
            pill.setAttribute("x", String(nx - nameW / 2)); pill.setAttribute("y", String(ny - 11));
            pill.setAttribute("width", String(nameW)); pill.setAttribute("height", "17"); pill.setAttribute("rx", "5");
            pill.setAttribute("fill", isC ? "#e5b869" : "#0b111d"); pill.setAttribute("fill-opacity", "0.94");
            const t = document.createElementNS(ns, "text");
            t.setAttribute("x", String(nx)); t.setAttribute("y", String(ny + 1)); t.setAttribute("text-anchor", "middle");
            t.setAttribute("fill", isC ? "#141008" : "#edf1f7"); t.setAttribute("font-size", "10"); t.setAttribute("font-weight", "700");
            t.textContent = nm;
            g.append(c, im, pill, t);
            g.addEventListener("click", () => { if (ch) this.openPwaCharacterModal(ch, visChars, doc.relationships || [], maxCh); });
            nodeG.appendChild(g);
          });
          svg.append(edgeG, nodeG);
          rBox.appendChild(svg);
        } else {
          rBox.textContent = `Đọc thêm để mở khóa mạng lưới quan hệ nhân vật (hiện đang ở ≤ Ch.${maxCh}).`;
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

      // 4. Progressive Anti-Spoiler Story Arcs (beats strictly <= maxCh)
      const aBox = document.getElementById("pwa-codex-arcs");
      if (aBox) {
        aBox.innerHTML = "";
        (doc.story_arcs || []).filter((a) => Number(a.start_chapter || 1) <= maxCh).forEach((a) => {
          const card = document.createElement("div");
          card.className = "settings-card";
          const h = document.createElement("h3");
          h.textContent = nfc(`${a.title} (Ch.${a.start_chapter}–${a.end_chapter})`);
          card.appendChild(h);
          const beats = Array.isArray(a.beats) ? a.beats.filter((bt) => Number(bt.unlock_chapter || a.start_chapter) <= maxCh) : [];
          if (beats.length) {
            beats.forEach((bt) => {
              const p = document.createElement("p");
              p.textContent = nfc(`• [Ch.${bt.unlock_chapter}] ${bt.text}`);
              card.appendChild(p);
            });
          } else if (Number(a.end_chapter || 99999) <= maxCh) {
            const p = document.createElement("p");
            p.textContent = nfc(a.summary_30s || "");
            card.appendChild(p);
          } else {
            const p = document.createElement("p");
            p.className = "muted";
            p.textContent = nfc(a.intro_safe || `Bạn đang ở đầu ${a.title} (≤ Ch.${maxCh}) — các diễn biến cuối quyển được ẩn để tránh spoiler.`);
            card.appendChild(p);
          }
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
      const bid = this.getActiveBookId();
      this._activeModalCharId = c.id;
      if (title) title.textContent = nfc(`🎭 ${c.name}`);
      body.innerHTML = "";
      const top = document.createElement("div");
      top.style.display = "flex"; top.style.gap = "12px"; top.style.flexWrap = "wrap";
      const im = document.createElement("img");
      im.className = "pwa-modal-portrait";
      im.alt = nfc(c.name);
      im.src = this.getEffectivePortrait(bid, c);
      const info = document.createElement("div");
      info.style.flex = "1 1 200px";
      const tierPart = (c.tier_label && nfc(c.tier_label) !== nfc(c.role)) ? ` · ${c.tier_label}` : "";
      const r = document.createElement("div"); r.className = "muted";
      r.textContent = nfc(`${c.role || ""}${tierPart} · ${c.faction || ""}`);
      const rm = document.createElement("div"); rm.style.margin = "4px 0"; rm.style.fontWeight = "700"; rm.style.color = "var(--accent)";
      rm.textContent = nfc(`⚔ ${c.realm || ""}`);
      const bio = document.createElement("p"); bio.style.margin = "6px 0"; bio.textContent = nfc(c.bio || "");
      const btnAv = document.createElement("button");
      btnAv.type = "button"; btnAv.className = "btn btn-secondary btn-sm";
      btnAv.textContent = "📷 Đổi ảnh đại diện (1:1)";
      btnAv.addEventListener("click", () => document.getElementById("input-pwa-custom-avatar")?.click());
      info.append(r, rm, bio, btnAv);
      top.append(im, info);
      body.appendChild(top);

      // Verbatim Evidence Quote box
      if (c.evidence_quote) {
        const ev = document.createElement("div");
        ev.className = "pwa-evidence-box";
        ev.textContent = nfc(`📖 Dẫn chứng Ch.${c.source_chapter || c.unlock_chapter || 1} (${c.confidence === "inferred" ? "Suy luận" : "Nguyên tác"}): "${c.evidence_quote}"`);
        body.appendChild(ev);
      }

      if (c.visual_look) {
        const vl = document.createElement("p"); vl.className = "muted"; vl.style.marginTop = "8px";
        vl.textContent = nfc(`🎨 Tạo hình Canon: ${c.visual_look}`);
        body.appendChild(vl);
      }

      // V53.0 Multi-Dimension Model Cards (2.5D Pixel Back To The Dawn · 2D Octopath · 3D Mature)
      if (c.model_cards && (c.model_cards["25d"] || c.model_cards["2d"] || c.model_cards["3d"])) {
        const mHdr = document.createElement("strong");
        mHdr.style.display = "block"; mHdr.style.marginTop = "12px"; mHdr.style.marginBottom = "6px";
        mHdr.textContent = "🧩 Bộ Model Đa Chiều (2.5D · 2D · 3D Trưởng Thành)";
        const mGrid = document.createElement("div");
        mGrid.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;";
        [["25d", "2.5D Pixel"], ["2d", "2D Pixel"], ["3d", "3D Trưởng Thành"]].forEach(([k, lbl]) => {
          if (!c.model_cards[k]) return;
          const cell = document.createElement("div");
          cell.style.cssText = "background:rgba(15,23,42,.6);border:1px solid rgba(148,163,184,.25);border-radius:10px;padding:6px;text-align:center;";
          const mi = document.createElement("img");
          mi.src = c.model_cards[k];
          mi.alt = nfc(`${c.name} ${lbl}`);
          mi.style.cssText = "width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:8px;display:block;";
          const cap = document.createElement("small");
          cap.style.cssText = "display:block;margin-top:4px;color:#fbbf24;font-weight:700;font-size:11px;";
          cap.textContent = lbl;
          cell.append(mi, cap);
          mGrid.appendChild(cell);
        });
        body.append(mHdr, mGrid);
      }

      // Character Gallery (if synced from PC Studio)
      if (Array.isArray(c.gallery) && c.gallery.length) {
        const gTitle = document.createElement("strong");
        gTitle.style.display = "block"; gTitle.style.marginTop = "10px";
        gTitle.textContent = `🖼 Bộ sưu tập ảnh nhân vật (${c.gallery.length})`;
        const gGrid = document.createElement("div");
        gGrid.className = "pwa-gallery-grid";
        c.gallery.forEach((gItem) => {
          const cell = document.createElement("div");
          cell.className = "pwa-gallery-item";
          const gi = document.createElement("img");
          gi.src = gItem.data_uri || gItem.url || "";
          gi.alt = nfc(gItem.variant_label || c.name);
          const cap = document.createElement("small");
          cap.textContent = nfc(gItem.variant_label || "Biến thể");
          cell.append(gi, cap);
          cell.addEventListener("click", () => {
            if (!gi.src) return;
            const cur = this.progressDoc.books[bid] || { book_id: bid };
            cur.custom_avatars = Object.assign({}, cur.custom_avatars || {}, { [c.id]: { data_uri: gi.src, updated_at: new Date().toISOString() } });
            this.progressDoc.books[bid] = cur;
            this.saveLocalProgress();
            im.src = gi.src;
            this.renderPwaCodex();
            this.toast("✓ Đã đặt ảnh này làm Avatar chính!");
          });
          gGrid.appendChild(cell);
        });
        body.append(gTitle, gGrid);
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
        playbackRate: this.playbackRate || 1.0,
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
        playback_rate: this.playbackRate,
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
      // 1. Optional Apps Script Relay inside ISOLATED try/catch with text/plain (zero CORS preflight!)
      if (this.cfg.relayUrl && this.cfg.relaySecret) {
        try {
          const r = await fetch(this.cfg.relayUrl, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ secret: this.cfg.relaySecret, progress: this.progressDoc })
          });
          if (r.ok) {
            const res = await r.json();
            if (res.ok && res.progress) {
              this.progressDoc = mergeProgressDocs(this.progressDoc, res.progress);
              this.saveLocalProgress();
              if (st) st.textContent = `✓ Đã đồng bộ qua Apps Script Relay (${reason}, rev ${this.progressDoc.revision})`;
              return this.progressDoc;
            }
          }
        } catch (_) {
          // Intentionally fall through to Google Drive API v3!
        }
      }

      // 2. Standard Google Drive API v3 (sync/progress_latest.json)
      try {
        if (!this.accessToken) return this.progressDoc;
        const f = await this.findDriveFileByName("progress_latest.json");
        let remoteDoc = { schema: "aki.drive.progress.v3", books: {} };
        if (f && f.id) {
          const gr = await this.driveFetch(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`);
          if (gr.status === 401) {
            this.accessToken = "";
            this.updateNetPill("🔒 Phiên Drive hết hạn · Bấm kết nối", true);
            return this.progressDoc;
          }
          if (gr.ok) remoteDoc = await gr.json();
        }
        // ADR-V52 Sync V3 > 90-day offline client reconciliation check
        try {
          const locTs = Date.parse(this.progressDoc?.updated_at || "") || 0;
          const remTs = Date.parse(remoteDoc?.updated_at || "") || 0;
          if (locTs > 0 && remTs > 0 && (remTs - locTs) > TOMBSTONE_TTL_MS) {
            this.toast("⚠ Thiết bị offline > 90 ngày: đã ưu tiên đối soát dữ liệu & mục đã xóa từ Google Drive 5TB.");
          }
        } catch (_) {}
        const merged = mergeProgressDocs(this.progressDoc, remoteDoc);
        this.progressDoc = merged;
        this.saveLocalProgress();

        if (f && f.id) {
          // V44.0 CAS headRevisionId conflict check before PATCH
          const prevHeadRev = f.headRevisionId || "";
          let writeDoc = merged;
          if (prevHeadRev) {
            try {
              const chk = await this.findDriveFileByName("progress_latest.json");
              if (chk && chk.headRevisionId && chk.headRevisionId !== prevHeadRev) {
                const gr2 = await this.driveFetch(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`);
                if (gr2.ok) {
                  writeDoc = mergeProgressDocs(writeDoc, await gr2.json());
                  this.progressDoc = writeDoc;
                  this.saveLocalProgress();
                }
              }
            } catch (_) {}
          }
          await this.driveFetch(`/upload/drive/v3/files/${encodeURIComponent(f.id)}?uploadType=media`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(writeDoc, null, 2)
          });
        } else {
          const syncFolder = await this.findDriveFileByName("sync");
          const boundary = "aki_pwa_prog_boundary_v430";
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
        if (st) st.textContent = `✓ Đồng bộ Sync V3 (${reason}, rev ${merged.revision}) · ${this.cfg.deviceName}`;
        return merged;
      } catch (e) {
        if (st) st.textContent = `Offline/Chờ mạng (${reason}): tiến độ đã lưu cục bộ.`;
        return this.progressDoc;
      }
    },

    async cacheAllChaptersOffline() {
      if (!this.libraryIndex || !this.libraryIndex.books) return;
      let saved = 0;
      for (const b of this.libraryIndex.books) {
        for (const ch of (b.chapters || [])) {
          const key = `./_offline/${b.book_id}/ch_${ch.chapter_number}.akichap`;
          const opfsHit = await window.AkiZipReader.openFromOpfs(key, String(ch.sha256 || ""));
          if (opfsHit) { opfsHit.revokeAll(); continue; }
          try {
            const { unpacked } = await this.fetchAkiChapResponse(b, ch);
            if (unpacked) unpacked.revokeAll();
            saved++;
          } catch (_) {}
        }
      }
      this.toast(`✓ Đã tải thêm ${saved} chương vào OPFS Offline!`);
      await this.refreshOfflineList();
      await this.renderLibraryCards();
    },

    registerMediaSessionHandlersOnly() {
      if (!("mediaSession" in navigator)) return;
      const audio = document.getElementById("pwa-audio");
      try {
        navigator.mediaSession.setActionHandler("play", () => audio && audio.play().catch(() => {}));
        navigator.mediaSession.setActionHandler("pause", () => audio && audio.pause());
        navigator.mediaSession.setActionHandler("seekbackward", () => { if (audio) { audio.currentTime = Math.max(0, audio.currentTime - 15); this.syncLineHighlight(audio.currentTime, true); } });
        navigator.mediaSession.setActionHandler("seekforward", () => { if (audio) { audio.currentTime = Math.min(audio.duration || 99999, audio.currentTime + 30); this.syncLineHighlight(audio.currentTime, true); } });
        navigator.mediaSession.setActionHandler("previoustrack", () => this.stepMediaChapter(-1, !audio?.paused));
        navigator.mediaSession.setActionHandler("nexttrack", () => this.stepMediaChapter(1, !audio?.paused));
      } catch (_) {}
    },

    updateMediaSession(artworkUrl) {
      if (!("mediaSession" in navigator) || !this.activeUnpacked) return;
      // V54.5 Lockscreen Hardening: NEVER touch MediaSession.metadata / artwork while document.hidden!
      if (document.hidden) return;
      try {
        const ch = this.activeUnpacked.chapter;
        const art = artworkUrl || (document.getElementById("pwa-listen-img")?.src || "");
        const meta = {
          title: nfc(`Ch.${ch.chapter_number} · ${ch.chapter_title || ""}`),
          artist: nfc(ch.book_title || "AKI Reader"),
          album: "AKI Cloud PWA V54.5"
        };
        if (art && !this.audioOnlyMode) meta.artwork = [{ src: art, sizes: "512x512", type: "image/webp" }];
        navigator.mediaSession.metadata = new MediaMetadata(meta);
        this.registerMediaSessionHandlersOnly();
      } catch (_) {}
    }
  };

  window.AkiPWA = AkiPWA;
  window.AkiCloudPWA = AkiPWA; // V54.5 canonical backwards-compat alias
  window.AkiPwaMergeProgress = mergeProgressDocs;
  window.AkiPwaMergeLwwLists = mergeLwwLists;
  document.addEventListener("DOMContentLoaded", () => AkiPWA.start());
})();
