(() => {
  "use strict";

  const undoStack = [];
  let sleepMarkSec = Number(localStorage.getItem("aki_pwa_sleep_mark_sec") || 0);
  let fadeTimer = null;
  let triageMode = false;
  let triageIdx = 0;
  let triageList = [];
  let triageState = { gender: "", isTop: false, isBad: false };
  let listenVrGender = "";

  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function getApp() { return window.AkiPWA; }

  // ==================== 1. QUICK 1-HAND TRIAGE MODE (iPHONE / TABLET >=44px) ====================
  function getFilteredAuditionVoices() {
    const app = getApp();
    const m = app && app._auditionManifest;
    if (!m || !Array.isArray(m.voices)) return [];
    const statusTab = app._audStatusFilter || "unrated";
    const source = document.getElementById("pwa-aud-source")?.value || "all";
    const tier = document.getElementById("pwa-aud-tier")?.value || "all";
    const gender = document.getElementById("pwa-aud-gender")?.value || "all";
    const accent = document.getElementById("pwa-aud-accent")?.value || "all";
    const q = (document.getElementById("pwa-aud-search")?.value || "").trim().toLowerCase();
    const ratings = (app.progressDoc && app.progressDoc.voice_ratings) || {};
    return m.voices.filter((v) => {
      const ur = ratings[v.group_id] || {};
      const isRated = ur.user_score_100 !== undefined && ur.user_score_100 !== null;
      if (statusTab === "unrated" && isRated) return false;
      if (statusTab === "rated" && !isRated) return false;
      const eng = v.engine_source || "voiceforge";
      if (source !== "all" && eng !== source) return false;
      const effG = ur.user_gender || v.verified_gender || (v.gender === "nu" ? "female" : "male");
      if (tier === "conflict" && !(v.gender_conflict && !ur.user_gender)) return false;
      if (tier !== "all" && tier !== "conflict" && v.tier !== tier) return false;
      if (gender === "nam" && effG !== "male") return false;
      if (gender === "nu" && effG !== "female") return false;
      if (accent !== "all" && v.accent !== accent) return false;
      if (q) {
        const hay = `${v.display_name} ${v.engine_label || ""} ${ur.user_alias || ""} ${ur.user_comment || ""} ${v.review_note || ""} ${v.recommended_roles || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderTriageCard() {
    const app = getApp();
    const card = document.getElementById("pwa-v46-triage-card");
    const listEl = document.getElementById("pwa-audition-list");
    if (!card || !app) return;
    triageList = getFilteredAuditionVoices();
    if (!triageMode || !triageList.length) {
      card.hidden = true;
      if (listEl) listEl.hidden = false;
      return;
    }
    card.hidden = false;
    if (listEl) listEl.hidden = true;
    if (triageIdx >= triageList.length) triageIdx = 0;
    const v = triageList[triageIdx];
    const ratings = (app.progressDoc && app.progressDoc.voice_ratings) || {};
    const ratedCount = triageList.filter((x) => Boolean(ratings[x.group_id])).length;
    const cur = ratings[v.group_id] || {};
    const effG = cur.user_gender || v.verified_gender || (v.gender === "nu" ? "female" : "male");

    triageState = {
      gender: cur.user_gender || effG,
      isTop: Boolean(cur.is_top),
      isBad: Boolean(cur.is_hidden),
    };

    document.getElementById("pwa-tr-progress").textContent = `⚡ Đã duyệt ${ratedCount} / ${triageList.length} giọng (Đang xem #${triageIdx + 1})`;
    document.getElementById("pwa-tr-fill").style.width = `${Math.round((ratedCount / Math.max(1, triageList.length)) * 100)}%`;
    document.getElementById("pwa-tr-name").textContent = cur.user_alias || v.display_name;
    document.getElementById("pwa-tr-sub").textContent = `${v.engine_label || "Voice Forge"} · ${effG === "female" ? "♀ Nữ" : (effG === "youth" ? "🧒 Thiếu niên" : "♂ Nam")} · ${v.avg_render_sec_per_line != null ? ("⚡ " + Number(v.avg_render_sec_per_line).toFixed(2) + "s/câu · ") : ""}F0 ${v.pitch_f0_hz || 0} Hz · SNR ${v.snr_db || 0} dB · ${v.accent_label || "Trung tính"}`;
    document.getElementById("pwa-tr-badge").textContent = `${v.tier} · ${Number(v.score_total || 0).toFixed(1)}/10`;
    const confEl = document.getElementById("pwa-tr-conflict-banner");
    const unresolved = Boolean(v.gender_conflict && !cur.user_gender);
    confEl.hidden = !unresolved;
    if (unresolved) confEl.textContent = `⚠ Lệch Nam/Nữ cần duyệt: ${v.gender_conflict_reason || "F0 khác tên file"}`;
    document.getElementById("pwa-tr-review").textContent = cur.user_comment || v.review_note || "";

    const sc = Number(cur.score || v.score_total || 8.5);
    document.getElementById("pwa-tr-slider").value = sc.toFixed(1);
    document.getElementById("pwa-tr-score-lbl").textContent = `${sc.toFixed(1)} / 10`;
    document.getElementById("pwa-tr-alias").value = cur.user_alias || "";
    document.getElementById("pwa-tr-comment").value = cur.user_comment || "";

    syncTriageButtons();
  }

  function syncTriageButtons() {
    document.querySelectorAll("[data-tr-gender]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.trGender === triageState.gender);
    });
    const bt = document.getElementById("btn-pwa-tr-top");
    const bb = document.getElementById("btn-pwa-tr-bad");
    if (bt) { bt.classList.toggle("is-active", triageState.isTop); bt.textContent = triageState.isTop ? "★ Top" : "☆ Top"; }
    if (bb) { bb.classList.toggle("is-active", triageState.isBad); bb.textContent = triageState.isBad ? "🚫 Đã loại" : "🚫 Loại"; }
  }

  async function autoPlayTriageSequence() {
    const app = getApp();
    if (!app || !triageList[triageIdx]) return;
    const v = triageList[triageIdx];
    const audioEl = document.getElementById("pwa-audition-audio");
    if (!audioEl) return;
    app.toast("▶ Đang phát 4s WAV gốc → 5s Bản Clone…");
    await app.playAuditionClip(v, "ref");
    setTimeout(() => {
      if (!triageMode) return;
      try { audioEl.pause(); } catch (_) {}
      setTimeout(() => {
        if (!triageMode) return;
        app.playAuditionClip(v, "clone").catch(() => {});
        setTimeout(() => { try { audioEl.pause(); } catch (_) {} }, 5200);
      }, 500);
    }, 4000);
  }

  function saveTriageAndNext() {
    const app = getApp();
    if (!app || !triageList[triageIdx]) return;
    const v = triageList[triageIdx];
    const score = Number(document.getElementById("pwa-tr-slider")?.value || 8.5);
    const alias = (document.getElementById("pwa-tr-alias")?.value || "").trim();
    const comment = (document.getElementById("pwa-tr-comment")?.value || "").trim();
    app.progressDoc.voice_ratings = app.progressDoc.voice_ratings || {};
    const prev = app.progressDoc.voice_ratings[v.group_id] || {};
    app.progressDoc.voice_ratings[v.group_id] = Object.assign({}, prev, {
      voice_id: v.group_id,
      display_name: v.display_name,
      engine_source: v.engine_source || "voiceforge",
      avg_render_sec_per_line: v.avg_render_sec_per_line || null,
      score,
      user_score_100: Math.round(score * 10),
      is_top: triageState.isTop,
      is_hidden: triageState.isBad,
      user_gender: triageState.gender,
      user_alias: alias,
      user_comment: comment,
      note: comment,
      tags: triageState.isTop ? ["top_triage"] : (triageState.isBad ? ["rejected_triage"] : []),
      device: app.cfg?.deviceName || "Mobile-PWA",
      updated_at: new Date().toISOString(),
    });
    app.saveProgressLocal();
    app.syncProgress("v46_quick_triage");
    app.renderVoiceAuditionArena?.();
    app.toast(`✓ Đã chấm "${alias || v.display_name}" (${Math.round(score * 10)}/100đ)`);
    triageIdx = (triageIdx + 1) % Math.max(1, triageList.length);
    renderTriageCard();
  }

  // ==================== 2. UNDO SEEK + SLEEP TIMER 15s FADE-OUT + PRESERVES PITCH ====================
  function initAudioUpgrades() {
    const audio = document.getElementById("pwa-audio");
    const btnUndo = document.getElementById("btn-pwa-undo-seek");
    const btnSleepMark = document.getElementById("btn-pwa-sleep-mark");
    if (!audio) return;
    audio.preservesPitch = true;
    audio.webkitPreservesPitch = true;
    audio.mozPreservesPitch = true;
    audio.addEventListener("ratechange", () => { audio.preservesPitch = true; audio.webkitPreservesPitch = true; });

    let lastStable = 0;
    audio.addEventListener("timeupdate", () => {
      if (!audio.seeking && Math.abs(audio.currentTime - lastStable) < 3.5) lastStable = audio.currentTime;
    });
    audio.addEventListener("seeking", () => {
      if (Math.abs(audio.currentTime - lastStable) >= 4.0) {
        undoStack.push(lastStable);
        if (undoStack.length > 5) undoStack.shift();
        if (btnUndo) btnUndo.hidden = false;
      }
    });
    btnUndo?.addEventListener("click", () => {
      if (!undoStack.length) return;
      const prev = undoStack.pop();
      lastStable = prev;
      audio.currentTime = prev;
      if (!undoStack.length) btnUndo.hidden = true;
      getApp()?.toast(`↩ Đã quay lại mốc cũ ${Math.floor(prev / 60)}:${String(Math.floor(prev % 60)).padStart(2, "0")}`);
    });

    // Sleep timer 15s smooth volume fade-out + sleep mark
    document.getElementById("pwa-sleep")?.addEventListener("change", (e) => {
      if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; audio.volume = 1.0; }
      const val = e.target.value;
      if (val === "0" || val === "chapter") return;
      const mins = parseInt(val, 10);
      if (!mins || mins <= 0) return;
      const endAt = Date.now() + mins * 60000;
      sleepMarkSec = audio.currentTime || 0;
      localStorage.setItem("aki_pwa_sleep_mark_sec", String(sleepMarkSec));
      if (btnSleepMark) btnSleepMark.hidden = false;
      fadeTimer = setInterval(() => {
        const rem = (endAt - Date.now()) / 1000;
        if (rem <= 15 && rem > 0) {
          audio.volume = Math.max(0.05, rem / 15.0);
        } else if (rem <= 0) {
          clearInterval(fadeTimer); fadeTimer = null;
          audio.pause();
          audio.volume = 1.0;
          getApp()?.toast("🌙 Hẹn ngủ đã fade-out 15s êm & lưu mốc trước khi ngủ!");
        }
      }, 500);
    });
    if (sleepMarkSec > 0 && btnSleepMark) btnSleepMark.hidden = false;
    btnSleepMark?.addEventListener("click", () => {
      audio.currentTime = sleepMarkSec;
      getApp()?.toast(`🌙 Quay lại mốc trước khi ngủ (${Math.floor(sleepMarkSec / 60)}:${String(Math.floor(sleepMarkSec % 60)).padStart(2, "0")})`);
    });

    // Save per-device listening minutes into device_stats[deviceName] (strictly isolated from PC P08!)
    let statTick = 0;
    audio.addEventListener("timeupdate", () => {
      if (audio.paused) return;
      if (Date.now() - statTick >= 30000) {
        statTick = Date.now();
        const app = getApp();
        if (!app || !app.progressDoc) return;
        const dev = app.cfg?.deviceName || "Mobile-PWA";
        app.progressDoc.device_stats = app.progressDoc.device_stats || {};
        const cur = app.progressDoc.device_stats[dev] || { device: dev, listen_min: 0, read_chapters: 0 };
        cur.listen_min = Math.round((Number(cur.listen_min || 0) + 0.5) * 10) / 10;
        cur.updated_at = new Date().toISOString();
        app.progressDoc.device_stats[dev] = cur;
        app.saveProgressLocal();
        renderDeviceStatsLine();
      }
    });
  }

  // ==================== 3. PER-DEVICE PREFS + QUOTE CARD PNG + SMART CATCH-UP + TIMELINE ====================
  function savePerDevicePrefs() {
    const app = getApp();
    if (!app || !app.progressDoc) return;
    const dev = app.cfg?.deviceName || "Mobile-PWA";
    app.progressDoc.device_prefs = app.progressDoc.device_prefs || {};
    app.progressDoc.device_prefs[dev] = {
      device: dev,
      fontSize: app.fontSize || 19,
      theme: document.documentElement.getAttribute("data-theme") || "dark",
      fontKey: localStorage.getItem("aki_pwa_font_key") || "literata",
      readAlign: localStorage.getItem("aki_pwa_read_align") || "left",
      updated_at: new Date().toISOString(),
    };
    app.saveProgressLocal();
  }

  function renderPwaQuoteCard(quote) {
    const canvas = document.getElementById("pwa-quote-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const theme = document.documentElement.getAttribute("data-theme") || "dark";
    ctx.fillStyle = theme === "amber" ? "#070502" : "#111622";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#e09f3e";
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.font = 'bold 72px "Literata", Georgia, serif';
    ctx.fillStyle = "#e09f3e";
    ctx.fillText("“", 82, 165);
    ctx.font = '34px "Literata", Georgia, serif';
    ctx.fillStyle = theme === "amber" ? "#f5d59c" : "#f3e9d2";
    const words = String(quote || "Hành trình vạn dặm bắt đầu từ một bước chân.").trim().split(/\s+/);
    let line = "", y = 240;
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > W - 180 && line) {
        ctx.fillText(line, 90, y); line = w; y += 54;
        if (y > H - 220) { line += "…"; break; }
      } else line = test;
    }
    if (line) ctx.fillText(line, 90, y);
    const app = getApp();
    ctx.fillStyle = "#e09f3e";
    ctx.fillRect(90, H - 170, 110, 3);
    ctx.font = 'bold 26px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(app?.activeBookTitle || "AKI Reader", 90, H - 122);
    ctx.font = '20px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`Chương ${app?.activeReadChapterNum || 1} · AKI Cloud PWA V46.0`, 90, H - 84);
    document.getElementById("pwa-quote-backdrop").hidden = false;
    document.getElementById("pwa-quote-modal").hidden = false;
  }

  function refreshPwaSmartCatchUp() {
    const app = getApp();
    const card = document.getElementById("pwa-v46-catchup");
    const body = document.getElementById("pwa-v46-catchup-body");
    if (!app || !card || !body) return;
    const ch = Number(app.activeReadChapterNum || 0);
    if (ch <= 1) { card.hidden = true; return; }
    const cx = app._codexBundle;
    const sums = cx && Array.isArray(cx.chapter_summaries) ? cx.chapter_summaries.filter((s) => Number(s.chapter_number) <= ch).slice(-3) : [];
    const chars = cx && Array.isArray(cx.characters) ? cx.characters.filter((c) => Number(c.unlock_chapter || 1) <= ch).slice(0, 4).map((c) => c.name) : [];
    const html = sums.length
      ? sums.map((s) => `<div>• <strong>Ch.${s.chapter_number}:</strong> ${esc(s.summary_vi)}</div>`).join("")
      : `<div>• Đang đọc tiếp <strong>Chương ${ch}</strong> · Bách khoa đã khóa 0% spoiler ≤ Ch.${ch}.</div>`;
    body.innerHTML = html + (chars.length ? `<div style="margin-top:4px">🎭 Nhân vật: <strong>${esc(chars.join(" · "))}</strong></div>` : "");
    card.hidden = false;
  }

  function enhancePwaCodexTimeline() {
    const modalBody = document.getElementById("pwa-modal-body");
    if (!modalBody) return;
    const obs = new MutationObserver(() => {
      if (modalBody.querySelector(".pwa-tl-wrap")) return;
      const app = getApp();
      const cx = app && app._codexBundle;
      const title = document.getElementById("pwa-modal-title")?.textContent || "";
      if (!cx || !Array.isArray(cx.characters)) return;
      const chObj = cx.characters.find((c) => title.includes(c.name));
      if (!chObj || !Array.isArray(chObj.milestones) || !chObj.milestones.length) return;
      const maxCh = Number(app._codexCustomMaxCh || app.activeReadChapterNum || 1);
      const ms = chObj.milestones.filter((m) => Number(m.unlock_chapter || 1) <= maxCh);
      if (!ms.length) return;
      const wrap = document.createElement("div");
      wrap.className = "pwa-tl-wrap";
      wrap.innerHTML = `<strong style="display:block;margin-top:12px">⏳ Dòng thời gian nhân vật (≤ Ch.${maxCh} · 0% Spoiler)</strong><div class="pwa-tl-list">` +
        ms.map((m) => `<div class="pwa-tl-item"><strong>Ch.${m.unlock_chapter || 1} · ${esc(m.realm || m.role || "")}</strong><div>${esc(m.bio || "")}</div></div>`).join("") + `</div>`;
      modalBody.appendChild(wrap);
    });
    obs.observe(modalBody, { childList: true });
  }

  function renderDeviceStatsLine() {
    const el = document.getElementById("pwa-v46-stats-line");
    const app = getApp();
    if (!el || !app || !app.progressDoc) return;
    const ds = Object.values(app.progressDoc.device_stats || {});
    if (!ds.length) { el.textContent = "📊 Thống kê đa thiết bị (tách bạch P08 PC): sẽ tự ghi khi bạn nghe & đọc."; return; }
    el.textContent = "📊 " + ds.map((d) => `${d.device}: 🎧 ${d.listen_min || 0}p · 📖 ${d.read_chapters || 0} ch`).join(" | ");
  }

  function init() {
    initAudioUpgrades();
    enhancePwaCodexTimeline();

    // Hook theme / font changes into per-device prefs
    ["btn-pwa-theme", "btn-pwa-font-inc", "btn-pwa-font-dec", "btn-pwa-align"].forEach((id) => {
      document.getElementById(id)?.addEventListener("click", () => setTimeout(savePerDevicePrefs, 60));
    });

    // Quick Triage Mode bindings
    document.getElementById("btn-pwa-quick-triage")?.addEventListener("click", () => {
      triageMode = !triageMode;
      renderTriageCard();
    });
    document.getElementById("btn-pwa-tr-exit")?.addEventListener("click", () => { triageMode = false; renderTriageCard(); });
    document.getElementById("btn-pwa-tr-autoplay")?.addEventListener("click", autoPlayTriageSequence);
    document.getElementById("btn-pwa-tr-next")?.addEventListener("click", saveTriageAndNext);
    document.getElementById("pwa-tr-slider")?.addEventListener("input", (e) => {
      document.getElementById("pwa-tr-score-lbl").textContent = `${Number(e.target.value).toFixed(1)} / 10`;
    });
    document.querySelectorAll("[data-tr-gender]").forEach((b) => {
      b.addEventListener("click", () => { triageState.gender = b.dataset.trGender; syncTriageButtons(); });
    });
    document.getElementById("btn-pwa-tr-top")?.addEventListener("click", () => {
      triageState.isTop = !triageState.isTop; if (triageState.isTop) triageState.isBad = false; syncTriageButtons();
    });
    document.getElementById("btn-pwa-tr-bad")?.addEventListener("click", () => {
      triageState.isBad = !triageState.isBad; if (triageState.isBad) triageState.isTop = false; syncTriageButtons();
    });

    // Listen in-player gender override & alias
    document.querySelectorAll("#pwa-vr-gender-row [data-pwa-vr-gender]").forEach((btn) => {
      btn.addEventListener("click", () => {
        listenVrGender = listenVrGender === btn.dataset.pwaVrGender ? "" : btn.dataset.pwaVrGender;
        document.querySelectorAll("#pwa-vr-gender-row [data-pwa-vr-gender]").forEach((b) => b.classList.toggle("is-active", b.dataset.pwaVrGender === listenVrGender));
      });
    });
    document.getElementById("btn-pwa-vr-save")?.addEventListener("click", () => {
      const app = getApp();
      if (!app || !app.progressDoc) return;
      const vid = document.getElementById("pwa-vr-target")?.value || "piper:luong-ngoc-ngan";
      const alias = (document.getElementById("pwa-vr-alias")?.value || "").trim();
      const comment = (document.getElementById("pwa-vr-note")?.value || "").trim();
      setTimeout(() => {
        const rec = app.progressDoc.voice_ratings && app.progressDoc.voice_ratings[vid];
        if (rec) {
          if (listenVrGender) rec.user_gender = listenVrGender;
          if (alias) rec.user_alias = alias;
          if (comment) rec.user_comment = comment;
          app.saveProgressLocal();
        }
      }, 40);
    });

    // Quote Card PNG
    document.getElementById("btn-pwa-v46-quote")?.addEventListener("click", () => {
      const sel = (window.getSelection?.().toString() || "").trim();
      renderPwaQuoteCard(sel);
    });
    document.getElementById("btn-pwa-quote-close")?.addEventListener("click", () => {
      document.getElementById("pwa-quote-backdrop").hidden = true;
      document.getElementById("pwa-quote-modal").hidden = true;
    });
    document.getElementById("btn-pwa-quote-dl")?.addEventListener("click", () => {
      const c = document.getElementById("pwa-quote-canvas");
      if (!c) return;
      const a = document.createElement("a");
      a.download = `aki_pwa_quote_ch${getApp()?.activeReadChapterNum || 1}.png`;
      a.href = c.toDataURL("image/png");
      a.click();
    });

    // Cross-book Global Highlights Search inside Drawer
    document.getElementById("pwa-v46-hl-global")?.addEventListener("input", (e) => {
      const q = (e.target.value || "").trim().toLowerCase();
      const app = getApp();
      const list = document.getElementById("pwa-drawer-hl-list");
      if (!app || !list || !q) return;
      const books = (app.progressDoc && app.progressDoc.books) || {};
      const hits = [];
      Object.entries(books).forEach(([bid, b]) => {
        (b.annotations || []).forEach((a) => {
          if (a.deleted) return;
          const hay = `${a.quote || ""} ${a.note || ""}`.toLowerCase();
          if (hay.includes(q)) hits.push({ bid, ch: a.chapter_number, quote: a.quote, note: a.note });
        });
      });
      list.innerHTML = hits.map((h) => `<div class="pwa-toc-item"><span><strong>Ch.${h.ch}</strong>: “${esc(h.quote)}”</span></div>`).join("") || `<div class="muted" style="padding:8px">Không thấy highlight khớp "${esc(q)}".</div>`;
    });

    // General Feedback Box (Sync V3 -> PC Qwen4-35B Taste Learner)
    document.getElementById("btn-pwa-v46-fb-send")?.addEventListener("click", () => {
      const app = getApp();
      const inp = document.getElementById("pwa-v46-fb-text");
      const text = (inp?.value || "").trim();
      if (!app || !text) return;
      const area = document.getElementById("pwa-v46-fb-area")?.value || "listen";
      app.progressDoc.taste_feedback = app.progressDoc.taste_feedback || [];
      app.progressDoc.taste_feedback.push({
        id: `fb_${Date.now()}`,
        area,
        text,
        device: app.cfg?.deviceName || "Mobile-PWA",
        updated_at: new Date().toISOString(),
      });
      app.saveProgressLocal();
      app.syncProgress("taste_feedback");
      inp.value = "";
      app.toast("✓ Đã lưu góp ý vào Sync V3 để AI học Gu cá nhân!");
    });

    // Smart Catch-Up on switching to read tab
    document.querySelectorAll('[data-tab="read"]').forEach((b) => b.addEventListener("click", () => setTimeout(refreshPwaSmartCatchUp, 200)));
    document.querySelectorAll('[data-tab="cloud"]').forEach((b) => b.addEventListener("click", () => setTimeout(renderDeviceStatsLine, 120)));
    setTimeout(renderDeviceStatsLine, 600);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.V46PWA = {
    openQuickTriage: () => { triageMode = true; renderTriageCard(); },
    renderTriageCard,
    renderPwaQuoteCard,
    refreshPwaSmartCatchUp,
  };
})();
