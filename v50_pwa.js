/* AKI Reader V54.6 Cloud PWA — Unified 0-100đ Voice Grading Sheet
   (22 Character Archetypes · 5 Age Bands · 20 Voice Colors/Personality · Render Speed Badge ·
    >=80đ Owner Priority + Speed Tie-Breaker · Active-Speaker Auto-Lock · 1-Tap Save & Next) */
(function () {
  "use strict";
  if (window.__AKI_V50_PWA_LOADED__) return;
  window.__AKI_V50_PWA_LOADED__ = true;

  var ARCHETYPES = [
    { id: "nam_chinh", label: "Nam chính" },
    { id: "nam_thu_chinh", label: "Nam thứ chính" },
    { id: "nam_phu", label: "Nam phụ" },
    { id: "nu_chinh", label: "Nữ chính" },
    { id: "nu_thu_chinh", label: "Nữ thứ chính" },
    { id: "nu_phu", label: "Nữ phụ" },
    { id: "dan_chuyen", label: "Dẫn chuyện" },
    { id: "thieu_nien_nam", label: "Thiếu niên nam" },
    { id: "thieu_nien_nu", label: "Thiếu niên nữ" },
    { id: "tre_em_nam", label: "Trẻ em nam" },
    { id: "tre_em_nu", label: "Trẻ em nữ" },
    { id: "trung_nien_nam", label: "Trung niên nam" },
    { id: "trung_nien_nu", label: "Trung niên nữ" },
    { id: "ong_lao", label: "Ông lão" },
    { id: "ba_lao", label: "Bà lão" },
    { id: "de_vuong", label: "Đế vương / Bề trên" },
    { id: "dai_nang", label: "Đại năng / Cao nhân" },
    { id: "kiem_khach", label: "Kiếm khách / Võ tướng" },
    { id: "muu_si", label: "Mưu sĩ / Văn nhân" },
    { id: "cong_tu", label: "Công tử / Thư sinh" },
    { id: "phan_dien", label: "Phản diện / Ma đầu" },
    { id: "quan_chung", label: "Quần chúng / Lính" }
  ];

  var AGE_BANDS = [
    { id: "tre_em", label: "Trẻ em (<12)" },
    { id: "thieu_nien", label: "Thiếu niên (13–19)" },
    { id: "thanh_nien", label: "Thanh niên (20–30)" },
    { id: "trung_nien", label: "Trung niên (31–55)" },
    { id: "cao_tuoi", label: "Cao tuổi (>55)" }
  ];

  var VOICE_COLORS = [
    { id: "trong_sang", label: "Trong sáng" },
    { id: "am_ap", label: "Ấm áp" },
    { id: "tram_am", label: "Trầm ấm" },
    { id: "uy_nghiem", label: "Trầm hùng / Uy nghiêm" },
    { id: "lanh_khoc", label: "Lãnh khốc / Băng giá" },
    { id: "nghiem_nghi", label: "Nghiêm nghị" },
    { id: "thien_luong", label: "Thiện lương / Hiền hòa" },
    { id: "ta_ac", label: "Tà ác / Âm trầm" },
    { id: "gian_xao", label: "Gian xảo / Mưu mô" },
    { id: "lanh_loi", label: "Lanh lợi / Tinh nghịch" },
    { id: "manh_me", label: "Mạnh mẽ / Khí khái" },
    { id: "diu_dang", label: "Dịu dàng / Thanh thoát" },
    { id: "kieu_ngao", label: "Kiêu ngạo / Khinh cuồng" },
    { id: "bi_thuong", label: "Bi thương / U uất" },
    { id: "hao_sang", label: "Hào sảng / Phóng khoáng" },
    { id: "khan_dac", label: "Khàn đặc / Tang thương" },
    { id: "sac_sao", label: "Đanh đá / Sắc sảo" },
    { id: "bi_an", label: "Bí ẩn / Ma mị" },
    { id: "muot_tu_nhien", label: "Mượt tự nhiên" },
    { id: "hoi_may_tap_am", label: "⚠ Hơi máy / Tạp âm" }
  ];

  var curVoice = null;
  var curVoiceList = [];
  var curActiveCtx = null;
  var replayStopTimer = null;
  var selArch = new Set();
  var selAges = new Set();
  var selColors = new Set();
  var selGender = "";
  var curScore100 = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function getApp() { return window.AkiPWA || window.AkiCloudPWA; }

  function injectStyles() {
    if (document.getElementById("v50-pwa-css")) return;
    var st = document.createElement("style");
    st.id = "v50-pwa-css";
    st.textContent = [
      "#v50-pwa-open-btn{background:linear-gradient(135deg,#10b981,#047857);color:#fff;border:none;border-radius:999px;padding:6px 11px;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap;height:34px;display:inline-flex;align-items:center;gap:4px;}",
      "@media(max-width:680px){#v50-pwa-open-btn{padding:5px 8px;font-size:11.5px;height:32px;}}",
      "#v50-pwa-modal-bg{position:fixed;inset:0;background:rgba(2,6,23,.86);z-index:10010;display:none;justify-content:center;align-items:flex-start;overflow-y:auto;padding:12px 10px 84px;}",
      "#v50-pwa-modal{width:100%;max-width:720px;background:#0f172a;border:1.5px solid #334155;border-radius:16px;color:#f8fafc;padding:15px;font-family:system-ui,sans-serif;}",
      ".v54-active-ctx{background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.45);border-radius:12px;padding:10px 12px;margin:8px 0 10px;display:flex;flex-direction:column;gap:6px;}",
      ".v54-active-ctx-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}",
      ".v54-active-quote{font-size:12.5px;color:#e2e8f0;line-height:1.45;font-style:italic;border-left:2px solid #10b981;padding-left:8px;}",
      ".v546-speed-strip{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0 10px;padding:8px 10px;border-radius:10px;background:rgba(59,130,246,.12);border:1px solid rgba(59,130,246,.35);font-size:12px;}",
      ".v50p-chips{display:flex;flex-wrap:wrap;gap:5px;margin:5px 0 10px;}",
      ".v50p-chip{background:#1e293b;border:1px solid #475569;color:#e2e8f0;border-radius:999px;padding:5px 10px;font-size:11.8px;cursor:pointer;min-height:34px;}",
      ".v50p-chip.on{background:#10b981;border-color:#34d399;color:#022c22;font-weight:700;}",
      ".v50p-chip.age-on{background:#38bdf8;border-color:#7dd3fc;color:#082f49;font-weight:700;}",
      ".v50p-chip.col-on{background:#f59e0b;border-color:#fbbf24;color:#111827;font-weight:700;}",
      ".v50p-pill{display:inline-block;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;margin-top:6px;}",
      ".v50p-pill.ok{background:rgba(16,185,129,.2);color:#6ee7b7;border:1px solid #10b981;}",
      ".v50p-pill.warn{background:rgba(245,158,11,.2);color:#fde68a;border:1px solid #f59e0b;}",
      ".v50p-pill.sys{background:rgba(148,163,184,.18);color:#cbd5e1;border:1px solid #64748b;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function getActiveVoiceContext() {
    var app = getApp();
    if (!app) return null;
    var ch = app.activeUnpacked && app.activeUnpacked.chapter;
    var audio = document.getElementById("pwa-audio");
    var t = audio ? Number(audio.currentTime || 0) : 0;
    var lt = null;
    if (ch && Array.isArray(ch.line_timings) && ch.line_timings.length) {
      if (typeof app.activeLineIdx === "number" && app.activeLineIdx >= 0 && app.activeLineIdx < ch.line_timings.length) {
        lt = ch.line_timings[app.activeLineIdx];
      } else {
        for (var i = 0; i < ch.line_timings.length; i++) {
          var row = ch.line_timings[i];
          if (t >= Number(row.start_sec || 0) - 0.15 && t <= Number(row.end_sec || 0) + 0.25) {
            lt = row; break;
          }
        }
        if (!lt) lt = ch.line_timings[0];
      }
    }
    if (!lt) return null;
    var info = typeof app.canonicalVoiceKeyFromLine === "function"
      ? app.canonicalVoiceKeyFromLine(lt)
      : { id: lt.voice_id || "piper:luong-ngoc-ngan", label: lt.voice_name || lt.speaker || "Piper Ngọc Ngạn" };
    return {
      voice_id: info.id,
      display_name: info.label,
      speaker: String(lt.speaker || "Người dẫn chuyện").normalize("NFC"),
      voice_name: String(lt.voice_name || info.label || "Piper Ngọc Ngạn").normalize("NFC"),
      text: String(lt.normalized_display_text || lt.text || "").normalize("NFC"),
      start_sec: Number(lt.start_sec || 0),
      end_sec: Number(lt.end_sec || (Number(lt.start_sec || 0) + 6)),
      chapter_number: Number(ch.chapter_number || app.activeReadChapterNum || 0)
    };
  }

  function stopReplayTimer() {
    if (replayStopTimer) { clearTimeout(replayStopTimer); replayStopTimer = null; }
  }

  function replayActiveLine() {
    var audio = document.getElementById("pwa-audio");
    var btn = document.getElementById("v54p-replay-line");
    if (!audio || !curActiveCtx) return;
    stopReplayTimer();
    var start = Math.max(0, Number(curActiveCtx.start_sec || 0) - 0.12);
    var end = Math.max(start + 1.2, Number(curActiveCtx.end_sec || (start + 5)) + 0.22);
    try {
      audio.currentTime = start;
      var p = audio.play();
      if (p && typeof p.catch === "function") p.catch(function () {});
      if (btn) btn.textContent = "🔊 Đang phát lại câu…";
      replayStopTimer = setTimeout(function () {
        try { audio.pause(); } catch (_) {}
        if (btn) btn.textContent = "🔊 Nghe lại câu này";
      }, Math.min(18000, Math.max(1500, Math.round((end - start) * 1000))));
    } catch (_) {}
  }

  function renderActiveBanner(ctx) {
    var box = document.getElementById("v54p-active-ctx");
    if (!box) return;
    if (!ctx) { box.hidden = true; return; }
    box.hidden = false;
    var lbl = document.getElementById("v54p-active-label");
    var qt = document.getElementById("v54p-active-quote");
    if (lbl) lbl.textContent = "🎙 Đang phát · " + ctx.speaker + " (" + ctx.voice_name + ")";
    if (qt) qt.textContent = ctx.text ? ("“" + ctx.text.slice(0, 180) + (ctx.text.length > 180 ? "…" : "") + "”") : "";
  }

  function updateBadge() {
    var pill = document.getElementById("v50p-score-pill");
    var rng = document.getElementById("v50p-score-range");
    var num = document.getElementById("v50p-score-num");
    if (!pill) return;
    if (curScore100 === null || curScore100 === undefined || isNaN(curScore100)) {
      pill.className = "v50p-pill sys";
      pill.textContent = "⚪ Chưa chấm — Hệ thống tự chọn theo điểm AI + tốc độ";
      if (num) num.value = "";
      return;
    }
    if (rng) rng.value = String(curScore100);
    if (num) num.value = String(curScore100);
    if (curScore100 >= 80) {
      pill.className = "v50p-pill ok";
      pill.textContent = "✅ " + curScore100 + "/100đ — ƯU TIÊN DÙNG (Nếu bằng điểm ±2đ sẽ ưu tiên giọng render nhanh hơn ⚡)";
    } else {
      pill.className = "v50p-pill warn";
      pill.textContent = "⚠ " + curScore100 + "/100đ (<80đ) — Để hệ thống tự chọn giọng tốt hơn";
    }
  }

  function renderChips() {
    document.querySelectorAll("#v50-pwa-modal [data-p-g]").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-p-g") === selGender);
    });
    var aBox = document.getElementById("v50p-arch");
    if (aBox) {
      aBox.innerHTML = ARCHETYPES.map(function (a) {
        return "<button type='button' class='v50p-chip " + (selArch.has(a.id) ? "on" : "") + "' data-a='" + esc(a.id) + "'>" + esc(a.label) + "</button>";
      }).join("");
      aBox.querySelectorAll("[data-a]").forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute("data-a");
          if (selArch.has(id)) selArch.delete(id); else selArch.add(id);
          renderChips();
        };
      });
    }
    var ageBox = document.getElementById("v50p-ages");
    if (ageBox) {
      ageBox.innerHTML = AGE_BANDS.map(function (ag) {
        return "<button type='button' class='v50p-chip " + (selAges.has(ag.id) ? "age-on" : "") + "' data-age='" + esc(ag.id) + "'>" + esc(ag.label) + "</button>";
      }).join("");
      ageBox.querySelectorAll("[data-age]").forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute("data-age");
          if (selAges.has(id)) selAges.delete(id); else selAges.add(id);
          renderChips();
        };
      });
    }
    var cBox = document.getElementById("v50p-colors");
    if (cBox) {
      var list = VOICE_COLORS.slice();
      selColors.forEach(function (c) {
        if (!list.some(function (x) { return x.id === c || x.label === c; })) list.push({ id: c, label: c });
      });
      cBox.innerHTML = list.map(function (c) {
        var active = selColors.has(c.id) || selColors.has(c.label);
        return "<button type='button' class='v50p-chip " + (active ? "col-on" : "") + "' data-c='" + esc(c.id) + "'>" + esc(c.label) + "</button>";
      }).join("");
      cBox.querySelectorAll("[data-c]").forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute("data-c");
          if (selColors.has(id)) selColors.delete(id); else selColors.add(id);
          renderChips();
        };
      });
    }
  }

  function matchVoiceInList(voices, activeCtx) {
    if (!activeCtx) return null;
    var vid = String(activeCtx.voice_id || "").toLowerCase();
    var vnm = String(activeCtx.voice_name || activeCtx.display_name || "").toLowerCase();
    for (var i = 0; i < voices.length; i++) {
      var v = voices[i];
      var gid = String(v.group_id || "").toLowerCase();
      var dn = String(v.display_name || "").toLowerCase();
      if (gid === vid || (vnm && (dn === vnm || dn.indexOf(vnm) !== -1 || vnm.indexOf(dn) !== -1))) return v;
    }
    return null;
  }

  function renderSpeedStrip(v) {
    var box = document.getElementById("v546-modal-speed");
    if (!box || !v) return;
    var eng = v.engine_label || (v.engine_source === "piper" ? "🚀 Piper ONNX" : (v.engine_source === "vieneu" ? "⚡ VieNeu Preset" : "🎙 Voice Forge"));
    var sec = v.avg_render_sec_per_line != null ? (Number(v.avg_render_sec_per_line).toFixed(2) + "s/câu") : "—";
    var rtf = v.rtf != null ? ("RTF " + Number(v.rtf).toFixed(2) + "×") : "";
    var spd = v.speed_label || "";
    var playHtml = "";
    if (v.ref_file_id || v.ref_m4a_name) playHtml += " <button type='button' class='v50p-chip' id='v546-modal-play-ref'>▶ Nghe mẫu gốc</button>";
    if (v.clone_file_id || v.clone_m4a_name) playHtml += " <button type='button' class='v50p-chip' id='v546-modal-play-clone'>🎙 Nghe Clone</button>";
    box.innerHTML = "<span><strong>" + esc(eng) + "</strong> · Tốc độ thực tế: <strong style='color:#6ee7b7'>" + esc(sec) + "</strong> " + esc(rtf) + " " + esc(spd) + "</span>" + playHtml;
    var app = getApp();
    document.getElementById("v546-modal-play-ref")?.addEventListener("click", function () { app?.playAuditionClip?.(v, "ref"); });
    document.getElementById("v546-modal-play-clone")?.addEventListener("click", function () { app?.playAuditionClip?.(v, "clone"); });
  }

  function populateVoiceSelect(activeCtx) {
    var app = getApp();
    var sel = document.getElementById("v50p-voice-sel");
    if (!sel) return;
    var rawVoices = (app && app._auditionManifest && app._auditionManifest.voices) || [];
    var voices = rawVoices.slice();
    if (!voices.length) {
      voices = [
        { group_id: "piper:luong-ngoc-ngan", display_name: "Piper Ngọc Ngạn (Dẫn chuyện)", engine_source: "piper", verified_gender: "male", score_total: 9.6, avg_render_sec_per_line: 0.25 }
      ];
    } else if (!voices.some(function (x) { return x.group_id === "piper:luong-ngoc-ngan"; })) {
      voices.unshift({ group_id: "piper:luong-ngoc-ngan", display_name: "Piper Ngọc Ngạn (Dẫn chuyện)", engine_source: "piper", verified_gender: "male", score_total: 9.6, avg_render_sec_per_line: 0.25 });
    }
    var lockedVoice = matchVoiceInList(voices, activeCtx);
    if (activeCtx && !lockedVoice) {
      lockedVoice = { group_id: activeCtx.voice_id, display_name: activeCtx.display_name, verified_gender: "male", score_total: 8.5 };
      voices.unshift(lockedVoice);
    }
    curVoiceList = voices;

    var ratings = (app && app.progressDoc && app.progressDoc.voice_ratings) || {};
    sel.innerHTML = voices.map(function (v) {
      var r = ratings[v.group_id] || {};
      var u100 = (r.user_score_100 !== undefined && r.user_score_100 !== null) ? (" [✓ " + r.user_score_100 + "đ]") : " [Chưa chấm]";
      var tag = (lockedVoice && v.group_id === lockedVoice.group_id) ? "▶ ĐANG PHÁT · " : "";
      var spd = v.avg_render_sec_per_line != null ? (" · " + Number(v.avg_render_sec_per_line).toFixed(2) + "s") : "";
      return "<option value='" + esc(v.group_id) + "'>" + esc(tag + (r.user_alias || v.display_name) + spd + u100) + "</option>";
    }).join("");
    sel.onchange = function () {
      var v = voices.find(function (x) { return x.group_id === sel.value; }) || voices[0];
      loadVoiceIntoForm(v);
    };
    var initial = lockedVoice || voices[0];
    if (initial) sel.value = initial.group_id;
    loadVoiceIntoForm(initial);
  }

  function loadVoiceIntoForm(v) {
    if (!v) return;
    curVoice = v;
    var app = getApp();
    var r = (app && app.progressDoc && app.progressDoc.voice_ratings && app.progressDoc.voice_ratings[v.group_id]) || {};
    selGender = r.user_gender || v.verified_gender || (v.gender === "nu" ? "female" : "male");
    selArch = new Set(r.suitable_archetypes || []);
    selAges = new Set(r.age_bands || []);
    selColors = new Set(r.voice_colors || []);
    curScore100 = (r.user_score_100 !== undefined && r.user_score_100 !== null)
      ? parseInt(r.user_score_100, 10)
      : (r.score && Number(r.score) > 0 ? Math.round(Number(r.score) * 10) : null);
    document.getElementById("v50p-alias").value = r.user_alias || "";
    document.getElementById("v50p-comment").value = r.user_comment || r.note || "";
    renderSpeedStrip(v);
    updateBadge();
    renderChips();
  }

  function saveCurrentRating(andNextUnrated) {
    var app = getApp();
    if (!app || !curVoice) return;
    app.progressDoc = app.progressDoc || {};
    app.progressDoc.voice_ratings = app.progressDoc.voice_ratings || {};
    var prev = app.progressDoc.voice_ratings[curVoice.group_id] || {};
    app.progressDoc.voice_ratings[curVoice.group_id] = Object.assign({}, prev, {
      voice_id: curVoice.group_id,
      display_name: curVoice.display_name,
      engine_source: curVoice.engine_source || "voiceforge",
      avg_render_sec_per_line: curVoice.avg_render_sec_per_line || null,
      score: curScore100 !== null ? (curScore100 / 10.0) : 0,
      user_score_100: curScore100,
      suitable_archetypes: Array.from(selArch),
      age_bands: Array.from(selAges),
      voice_colors: Array.from(selColors),
      user_gender: selGender,
      user_alias: (document.getElementById("v50p-alias").value || "").trim(),
      user_comment: (document.getElementById("v50p-comment").value || "").trim(),
      note: (document.getElementById("v50p-comment").value || "").trim(),
      speaker_context: (curActiveCtx && curActiveCtx.speaker) || "",
      chapter_number: (curActiveCtx && curActiveCtx.chapter_number) || Number(app.activeReadChapterNum || 0),
      device: (app.cfg && app.cfg.deviceName) || "Mobile-PWA",
      updated_at: new Date().toISOString()
    });
    if (typeof app.saveLocalProgress === "function") app.saveLocalProgress();
    else if (typeof app.saveProgressLocal === "function") app.saveProgressLocal();
    if (typeof app.syncProgress === "function") app.syncProgress("v546_voice_rating_100");
    if (typeof app.renderVoiceAuditionArena === "function") app.renderVoiceAuditionArena();
    if (typeof app.toast === "function") {
      app.toast("✅ Đã lưu \"" + curVoice.display_name + "\": " + (curScore100 === null ? "Hệ thống tự chọn" : (curScore100 + "/100đ")) + " · Sync V3!");
    }

    if (andNextUnrated && curVoiceList.length) {
      var ratings = app.progressDoc.voice_ratings || {};
      var idx = curVoiceList.findIndex(function (x) { return x.group_id === curVoice.group_id; });
      var nextV = null;
      for (var step = 1; step <= curVoiceList.length; step++) {
        var cand = curVoiceList[(idx + step) % curVoiceList.length];
        var rr = ratings[cand.group_id];
        if (!rr || rr.user_score_100 === undefined || rr.user_score_100 === null) {
          nextV = cand; break;
        }
      }
      if (nextV) {
        var sel = document.getElementById("v50p-voice-sel");
        if (sel) sel.value = nextV.group_id;
        loadVoiceIntoForm(nextV);
        return;
      } else {
        app?.toast?.("🎉 Tuyệt vời! Bạn đã chấm xong toàn bộ giọng trong danh sách hiện tại!");
      }
    }
    stopReplayTimer();
    var bg = document.getElementById("v50-pwa-modal-bg");
    if (bg) bg.style.display = "none";
  }

  function openForActiveLine() {
    var bg = document.getElementById("v50-pwa-modal-bg");
    if (!bg) return;
    curActiveCtx = getActiveVoiceContext();
    renderActiveBanner(curActiveCtx);
    bg.style.display = "flex";
    populateVoiceSelect(curActiveCtx);
  }

  function buildUI() {
    if (document.getElementById("v50-pwa-modal-bg")) return;
    var btn = document.createElement("button");
    btn.id = "v50-pwa-open-btn";
    btn.type = "button";
    btn.textContent = "🎙 100đ";
    btn.title = "Chấm điểm giọng 0–100đ · 22 vai · 5 độ tuổi · 20 màu giọng · Tốc độ render";
    btn.onclick = openForActiveLine;
    var actHost = document.querySelector(".pwa-actions");
    if (actHost) actHost.insertBefore(btn, actHost.firstChild);
    else document.body.appendChild(btn);

    var bg = document.createElement("div");
    bg.id = "v50-pwa-modal-bg";
    bg.innerHTML = [
      "<div id='v50-pwa-modal'>",
      "  <div style='display:flex;justify-content:space-between;align-items:center;'>",
      "    <strong style='font-size:15px;color:#fbbf24;'>🎙 Chấm Điểm Giọng Chi Tiết (0–100đ · 22 Vai · 5 Tuổi · 20 Màu · Tốc Độ)</strong>",
      "    <button type='button' id='v50p-close' class='v50p-chip'>✕</button>",
      "  </div>",
      "  <div id='v54p-active-ctx' class='v54-active-ctx' hidden>",
      "    <div class='v54-active-ctx-top'>",
      "      <strong id='v54p-active-label' style='font-size:12.5px;color:#6ee7b7;'>🎙 Đang phát</strong>",
      "      <button type='button' id='v54p-replay-line' class='v50p-chip on'>🔊 Nghe lại câu này</button>",
      "    </div>",
      "    <div id='v54p-active-quote' class='v54-active-quote'></div>",
      "  </div>",
      "  <p style='font-size:11.8px;color:#94a3b8;margin:6px 0;'>≥ 80đ: Ưu tiên tuyệt đối dùng theo bạn (bằng điểm ±2đ sẽ ưu tiên giọng render nhanh hơn ⚡) · &lt; 80đ hoặc Chưa chấm: Hệ thống tự chọn.</p>",
      "  <select id='v50p-voice-sel' class='pwa-select' style='width:100%;margin-bottom:6px;'></select>",
      "  <div id='v546-modal-speed' class='v546-speed-strip'></div>",
      "  <div style='display:flex;align-items:center;gap:8px;flex-wrap:wrap;'>",
      "    <input id='v50p-score-range' type='range' min='0' max='100' step='1' value='85' style='flex:1;min-width:140px;'/>",
      "    <input id='v50p-score-num' type='number' min='0' max='100' placeholder='Chưa chấm' class='pwa-input' style='width:88px;text-align:center;font-weight:700;'/>",
      "    <button type='button' id='v50p-clear' class='v50p-chip'>↺ Hệ thống chấm</button>",
      "  </div>",
      "  <div id='v50p-score-pill' class='v50p-pill sys'>⚪ Chưa chấm</div>",
      "  <div style='margin-top:8px;font-size:12px;color:#94a3b8;font-weight:700'>1. Giới tính giọng:</div>",
      "  <div class='v50p-chips'><button type='button' class='v50p-chip' data-p-g='male'>♂ Nam</button><button type='button' class='v50p-chip' data-p-g='female'>♀ Nữ</button><button type='button' class='v50p-chip' data-p-g='youth'>🧒 Trẻ em / Thiếu niên</button></div>",
      "  <div style='font-size:12px;color:#94a3b8;font-weight:700'>2. Độ tuổi phù hợp (5 mức):</div><div id='v50p-ages' class='v50p-chips'></div>",
      "  <div style='font-size:12px;color:#94a3b8;font-weight:700'>3. Vai diễn &amp; Hình mẫu nhân vật (22 vai):</div><div id='v50p-arch' class='v50p-chips'></div>",
      "  <div style='font-size:12px;color:#94a3b8;font-weight:700'>4. Màu giọng &amp; Tính cách (20 đặc trưng):</div><div id='v50p-colors' class='v50p-chips'></div>",
      "  <div style='display:flex;gap:6px;margin-bottom:8px;'><input id='v50p-custom-col' class='pwa-input' style='flex:1;' placeholder='Thêm màu giọng / tính cách khác...'/><button type='button' id='v50p-add-col' class='v50p-chip'>+ Thêm</button></div>",
      "  <input id='v50p-alias' class='pwa-input' style='width:100%;margin-bottom:6px;' placeholder='Bí danh gợi nhớ (vd: Giọng Khương Vọng chuẩn, Giọng Đế vương trầm)...'/>",
      "  <input id='v50p-comment' class='pwa-input' style='width:100%;margin-bottom:10px;' placeholder='Nhận xét chi tiết của bạn...'/>",
      "  <div style='display:flex;gap:8px;flex-wrap:wrap'>",
      "    <button type='button' id='v50p-save' class='btn btn-secondary' style='flex:1'>💾 Lưu &amp; Đóng</button>",
      "    <button type='button' id='v50p-save-next' class='btn btn-primary' style='flex:1.4'>⏭ Lưu &amp; Chấm giọng chưa chấm tiếp theo</button>",
      "  </div>",
      "  <hr style='border:0;border-top:1px solid #334155;margin:12px 0;'/>",
      "  <button type='button' id='v50p-build-bible' class='btn btn-ghost btn-sm' style='width:100%;'>🧬 Gửi lệnh PC: Xây Character Bible Toàn Truyện (Pha 1+2)</button>",
      "</div>"
    ].join("");
    document.body.appendChild(bg);

    document.getElementById("v54p-replay-line").onclick = replayActiveLine;
    document.getElementById("v50p-build-bible").onclick = function () {
      var app = getApp();
      var rem = window.V48Remote;
      var bid = (app && (app.activeBookId || (app.activeChapterMeta && app.activeChapterMeta.book_id))) || "";
      if (!rem || typeof rem.enqueueCommand !== "function") {
        if (app && app.toast) app.toast("Hãy mở tab Điều khiển PC để ghép đôi trước khi gửi lệnh.");
        return;
      }
      rem.enqueueCommand("BUILD_FULL_BIBLE", { book_id: bid, max_chars: 100, max_variants_chars: 25, max_locations: 14 });
      if (app && app.toast) app.toast("🚀 Đã gửi lệnh Xây Character Bible Toàn Truyện (Pha 1+2) tới Admin-PC!");
      stopReplayTimer();
      bg.style.display = "none";
    };

    document.getElementById("v50p-close").onclick = function () { stopReplayTimer(); bg.style.display = "none"; };
    document.getElementById("v50p-score-range").oninput = function (e) { curScore100 = parseInt(e.target.value, 10); updateBadge(); };
    document.getElementById("v50p-score-num").oninput = function (e) {
      var v = String(e.target.value || "").trim();
      curScore100 = v === "" ? null : Math.max(0, Math.min(100, parseInt(v, 10) || 0));
      updateBadge();
    };
    document.getElementById("v50p-clear").onclick = function () { curScore100 = null; updateBadge(); };
    bg.querySelectorAll("[data-p-g]").forEach(function (b) { b.onclick = function () { selGender = b.getAttribute("data-p-g"); renderChips(); }; });
    document.getElementById("v50p-add-col").onclick = function () {
      var inp = document.getElementById("v50p-custom-col");
      var v = (inp.value || "").trim();
      if (v) { selColors.add(v); inp.value = ""; renderChips(); }
    };
    document.getElementById("v50p-save").onclick = function () { saveCurrentRating(false); };
    document.getElementById("v50p-save-next").onclick = function () { saveCurrentRating(true); };
  }

  function openForVoice(voiceObj) {
    var bg = document.getElementById("v50-pwa-modal-bg");
    if (!bg) return;
    curActiveCtx = null;
    renderActiveBanner(null);
    bg.style.display = "flex";
    var synthCtx = voiceObj ? {
      voice_id: voiceObj.group_id || voiceObj.voice_id || "",
      voice_name: voiceObj.display_name || "",
      display_name: voiceObj.display_name || voiceObj.group_id || ""
    } : null;
    populateVoiceSelect(synthCtx);
  }

  window.AkiV54VoiceRating = {
    openForActiveLine: openForActiveLine,
    openForVoice: openForVoice,
    getActiveVoiceContext: getActiveVoiceContext,
    replayActiveLine: replayActiveLine,
    ARCHETYPES: ARCHETYPES,
    AGE_BANDS: AGE_BANDS,
    VOICE_COLORS: VOICE_COLORS
  };

  function init() { injectStyles(); buildUI(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
