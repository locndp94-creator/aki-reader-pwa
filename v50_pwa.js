/* AKI Reader V50.0 Cloud PWA — 100-Point Voice Rating (12 Character Archetypes · 16 Voice Colors · >=80 Priority Rule) */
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
    { id: "tre_em_nam", label: "Trẻ em nam" },
    { id: "tre_em_nu", label: "Trẻ em nữ" },
    { id: "ong_lao", label: "Ông lão" },
    { id: "ba_lao", label: "Bà lão" },
    { id: "thieu_nien_nam", label: "Thiếu niên nam" },
    { id: "thieu_nien_nu", label: "Thiếu niên nữ" }
  ];
  var VOICE_COLORS = [
    { id: "trong_sang", label: "Trong sáng" },
    { id: "thien_luong", label: "Thiện lương" },
    { id: "ta_ac", label: "Tà ác" },
    { id: "nghiem_nghi", label: "Nghiêm nghị" },
    { id: "lanh_khoc", label: "Lãnh khốc" },
    { id: "am_ap", label: "Ấm áp" },
    { id: "tram_trong", label: "Trầm trọng" },
    { id: "khan_dac", label: "Khàn đặc" },
    { id: "manh_me", label: "Mạnh mẽ" },
    { id: "gian_xao", label: "Gian xảo" },
    { id: "lanh_loi", label: "Lanh lợi" },
    { id: "hao_sang", label: "Hào sảng" },
    { id: "diu_dang", label: "Dịu dàng" },
    { id: "uy_nghiem", label: "Uy nghiêm" },
    { id: "bi_an", label: "Bí ẩn" },
    { id: "hai_huoc", label: "Hài hước" }
  ];

  var curVoice = null;
  var selArch = new Set();
  var selColors = new Set();
  var selGender = "";
  var curScore100 = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function getApp() { return window.AkiPWA; }

  function injectStyles() {
    if (document.getElementById("v50-pwa-css")) return;
    var st = document.createElement("style");
    st.id = "v50-pwa-css";
    st.textContent = [
      "#v50-pwa-open-btn{background:linear-gradient(135deg,#10b981,#047857);color:#fff;border:none;border-radius:999px;padding:6px 11px;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap;height:34px;display:inline-flex;align-items:center;gap:4px;}",
      "@media(max-width:680px){#v50-pwa-open-btn{padding:5px 8px;font-size:11.5px;height:32px;}}",
      "#v50-pwa-modal-bg{position:fixed;inset:0;background:rgba(2,6,23,.86);z-index:10010;display:none;justify-content:center;align-items:flex-start;overflow-y:auto;padding:16px 10px 84px;}",
      "#v50-pwa-modal{width:100%;max-width:680px;background:#0f172a;border:1.5px solid #334155;border-radius:16px;color:#f8fafc;padding:16px;font-family:system-ui,sans-serif;}",
      ".v50p-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px;}",
      ".v50p-chip{background:#1e293b;border:1px solid #475569;color:#e2e8f0;border-radius:999px;padding:6px 11px;font-size:12px;cursor:pointer;min-height:36px;}",
      ".v50p-chip.on{background:#10b981;border-color:#34d399;color:#022c22;font-weight:700;}",
      ".v50p-chip.col-on{background:#f59e0b;border-color:#fbbf24;color:#111827;font-weight:700;}",
      ".v50p-pill{display:inline-block;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;margin-top:6px;}",
      ".v50p-pill.ok{background:rgba(16,185,129,.2);color:#6ee7b7;border:1px solid #10b981;}",
      ".v50p-pill.warn{background:rgba(245,158,11,.2);color:#fde68a;border:1px solid #f59e0b;}",
      ".v50p-pill.sys{background:rgba(148,163,184,.18);color:#cbd5e1;border:1px solid #64748b;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function updateBadge() {
    var pill = document.getElementById("v50p-score-pill");
    var num = document.getElementById("v50p-score-num");
    var rng = document.getElementById("v50p-score-range");
    if (!pill) return;
    if (curScore100 === null) {
      pill.className = "v50p-pill sys";
      pill.textContent = "⚪ Chưa chấm → Hệ thống tự đánh giá";
      if (num) num.value = "";
      if (rng) rng.value = "80";
    } else if (curScore100 >= 80) {
      pill.className = "v50p-pill ok";
      pill.textContent = "🟢 " + curScore100 + "/100 (≥80đ) → ƯU TIÊN DÙNG theo bạn";
      if (num) num.value = String(curScore100);
      if (rng) rng.value = String(curScore100);
    } else {
      pill.className = "v50p-pill warn";
      pill.textContent = "🟡 " + curScore100 + "/100 (<80đ) → Để hệ thống tự lựa chọn";
      if (num) num.value = String(curScore100);
      if (rng) rng.value = String(curScore100);
    }
  }

  function renderChips() {
    var ah = document.getElementById("v50p-arch");
    var ch = document.getElementById("v50p-colors");
    if (ah) {
      ah.innerHTML = ARCHETYPES.map(function (a) {
        return "<button type='button' class='v50p-chip" + (selArch.has(a.id) ? " on" : "") + "' data-p-arch='" + a.id + "'>" + a.label + "</button>";
      }).join("");
      ah.querySelectorAll("[data-p-arch]").forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute("data-p-arch");
          if (selArch.has(id)) selArch.delete(id); else selArch.add(id);
          renderChips();
        };
      });
    }
    if (ch) {
      var allC = VOICE_COLORS.slice();
      selColors.forEach(function (c) {
        if (!allC.some(function (x) { return x.id === c; })) allC.push({ id: c, label: c });
      });
      ch.innerHTML = allC.map(function (c) {
        return "<button type='button' class='v50p-chip" + (selColors.has(c.id) ? " col-on" : "") + "' data-p-col='" + esc(c.id) + "'>" + esc(c.label) + "</button>";
      }).join("");
      ch.querySelectorAll("[data-p-col]").forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute("data-p-col");
          if (selColors.has(id)) selColors.delete(id); else selColors.add(id);
          renderChips();
        };
      });
    }
    document.querySelectorAll("[data-p-g]").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-p-g") === selGender);
    });
  }

  function populateVoiceSelect() {
    var app = getApp();
    var sel = document.getElementById("v50p-voice-sel");
    if (!sel) return;
    var voices = (app && app._auditionManifest && app._auditionManifest.voices) || [];
    if (!voices.length) {
      voices = [
        { group_id: "piper:luong-ngoc-ngan", display_name: "Piper Ngọc Ngạn (Dẫn chuyện)", verified_gender: "male", score_total: 9.5 },
        { group_id: "vf45_voiceforge-cl0295_e06c4a", display_name: "voiceforge cl0295 (Tier S)", verified_gender: "male", score_total: 9.2 },
        { group_id: "vf45_char-girl-c01-b02_8b4c70", display_name: "CHAR GIRL C01 B02 (Tier S)", verified_gender: "female", score_total: 9.1 }
      ];
    }
    var ratings = (app && app.progressDoc && app.progressDoc.voice_ratings) || {};
    sel.innerHTML = voices.slice(0, 200).map(function (v) {
      var r = ratings[v.group_id] || {};
      var u100 = (r.user_score_100 !== undefined && r.user_score_100 !== null) ? (" [" + r.user_score_100 + "đ]") : "";
      return "<option value='" + esc(v.group_id) + "'>" + esc((r.user_alias || v.display_name) + u100) + "</option>";
    }).join("");
    sel.onchange = function () {
      var v = voices.find(function (x) { return x.group_id === sel.value; }) || voices[0];
      loadVoiceIntoForm(v);
    };
    loadVoiceIntoForm(voices[0]);
  }

  function loadVoiceIntoForm(v) {
    if (!v) return;
    curVoice = v;
    var app = getApp();
    var r = (app && app.progressDoc && app.progressDoc.voice_ratings && app.progressDoc.voice_ratings[v.group_id]) || {};
    selGender = r.user_gender || v.verified_gender || (v.gender === "nu" ? "female" : "male");
    selArch = new Set(r.suitable_archetypes || r.recommended_roles || []);
    selColors = new Set(r.voice_colors || []);
    curScore100 = (r.user_score_100 !== undefined && r.user_score_100 !== null)
      ? parseInt(r.user_score_100, 10)
      : (r.score && Number(r.score) > 0 ? Math.round(Number(r.score) * 10) : null);
    document.getElementById("v50p-alias").value = r.user_alias || "";
    document.getElementById("v50p-comment").value = r.user_comment || r.note || "";
    updateBadge();
    renderChips();
  }

  function buildUI() {
    if (document.getElementById("v50-pwa-modal-bg")) return;
    var btn = document.createElement("button");
    btn.id = "v50-pwa-open-btn";
    btn.type = "button";
    btn.textContent = "🎙️ 100đ";
    btn.title = "Chấm điểm giọng 0–100đ · 12 kiểu nhân vật · 16 màu giọng";
    btn.onclick = function () {
      document.getElementById("v50-pwa-modal-bg").style.display = "flex";
      populateVoiceSelect();
    };
    var actHost = document.querySelector(".pwa-actions");
    if (actHost) actHost.insertBefore(btn, actHost.firstChild);
    else document.body.appendChild(btn);

    var bg = document.createElement("div");
    bg.id = "v50-pwa-modal-bg";
    bg.innerHTML = [
      "<div id='v50-pwa-modal'>",
      "  <div style='display:flex;justify-content:space-between;align-items:center;'>",
      "    <strong style='font-size:15px;color:#fbbf24;'>🎙️ V50.0 Đánh Giá Giọng (12 Kiểu NV · 16 Màu Giọng · 0–100đ)</strong>",
      "    <button type='button' id='v50p-close' class='v50p-chip'>✕</button>",
      "  </div>",
      "  <p style='font-size:12px;color:#94a3b8;margin:6px 0;'>≥ 80đ: Ưu tiên tuyệt đối dùng theo bạn · &lt; 80đ hoặc Chưa chấm: Để hệ thống tự chọn (đồng bộ 2 chiều Drive 5TB).</p>",
      "  <select id='v50p-voice-sel' class='pwa-select' style='width:100%;margin-bottom:10px;'></select>",
      "  <div style='display:flex;align-items:center;gap:8px;flex-wrap:wrap;'>",
      "    <input id='v50p-score-range' type='range' min='0' max='100' step='1' value='80' style='flex:1;min-width:140px;'/>",
      "    <input id='v50p-score-num' type='number' min='0' max='100' placeholder='Chưa chấm' class='pwa-input' style='width:88px;text-align:center;font-weight:700;'/>",
      "    <button type='button' id='v50p-clear' class='v50p-chip'>↺ Hệ thống chấm</button>",
      "  </div>",
      "  <div id='v50p-score-pill' class='v50p-pill sys'>⚪ Chưa chấm</div>",
      "  <div style='margin-top:10px;font-size:12px;color:#94a3b8;'>Giới tính:</div>",
      "  <div class='v50p-chips'><button type='button' class='v50p-chip' data-p-g='male'>♂ Nam</button><button type='button' class='v50p-chip' data-p-g='female'>♀ Nữ</button><button type='button' class='v50p-chip' data-p-g='youth'>🧒 Trẻ em/Thiếu niên</button></div>",
      "  <div style='font-size:12px;color:#94a3b8;'>Kiểu nhân vật phù hợp (12 chuẩn):</div><div id='v50p-arch' class='v50p-chips'></div>",
      "  <div style='font-size:12px;color:#94a3b8;'>Màu giọng (16 chuẩn):</div><div id='v50p-colors' class='v50p-chips'></div>",
      "  <div style='display:flex;gap:6px;margin-bottom:8px;'><input id='v50p-custom-col' class='pwa-input' style='flex:1;' placeholder='Thêm màu giọng khác...'/><button type='button' id='v50p-add-col' class='v50p-chip'>+ Thêm</button></div>",
      "  <input id='v50p-alias' class='pwa-input' style='width:100%;margin-bottom:6px;' placeholder='Bí danh gợi nhớ...'/>",
      "  <input id='v50p-comment' class='pwa-input' style='width:100%;margin-bottom:10px;' placeholder='Nhận xét của bạn...'/>",
      "  <button type='button' id='v50p-save' class='btn btn-primary' style='width:100%;'>💾 Lưu &amp; Đồng Bộ Google Drive 5TB</button>",
      "  <hr style='border:0;border-top:1px solid #334155;margin:12px 0;'/>",
      "  <div style='font-size:12px;color:#cbd5e1;margin-bottom:6px;'><strong>📚 Quy Trình Bible-First Toàn Truyện (Cho Mọi Sách Mới):</strong> Quét toàn bộ chương → Bách khoa Nhân vật, Thế giới, Quan hệ, Biến cố → Dựng trọn bộ Model Ảnh &amp; Phân vai Giọng trước khi Render.</div>",
      "  <button type='button' id='v50p-build-bible' class='btn btn-secondary' style='width:100%;'>🧬 Gửi lệnh PC: Xây Character Bible Toàn Truyện (Pha 1+2)</button>",
      "</div>"
    ].join("");
    document.body.appendChild(bg);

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
      bg.style.display = "none";
    };

    document.getElementById("v50p-close").onclick = function () { bg.style.display = "none"; };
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
    document.getElementById("v50p-save").onclick = function () {
      var app = getApp();
      if (!app || !curVoice) return;
      app.progressDoc = app.progressDoc || {};
      app.progressDoc.voice_ratings = app.progressDoc.voice_ratings || {};
      app.progressDoc.voice_ratings[curVoice.group_id] = {
        voice_id: curVoice.group_id,
        display_name: curVoice.display_name,
        score: curScore100 !== null ? (curScore100 / 10.0) : 0,
        user_score_100: curScore100,
        suitable_archetypes: Array.from(selArch),
        voice_colors: Array.from(selColors),
        user_gender: selGender,
        user_alias: (document.getElementById("v50p-alias").value || "").trim(),
        user_comment: (document.getElementById("v50p-comment").value || "").trim(),
        note: (document.getElementById("v50p-comment").value || "").trim(),
        device: (app.cfg && app.cfg.deviceName) || "Mobile-PWA",
        updated_at: new Date().toISOString()
      };
      if (typeof app.saveProgressLocal === "function") app.saveProgressLocal();
      if (typeof app.syncProgress === "function") app.syncProgress("v50_voice_rating_100");
      if (typeof app.toast === "function") app.toast("✅ Đã lưu đánh giá V50.0 (" + (curScore100 === null ? "Hệ thống tự chọn" : (curScore100 + "/100đ")) + ")!");
      bg.style.display = "none";
    };
  }

  function init() { injectStyles(); buildUI(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
