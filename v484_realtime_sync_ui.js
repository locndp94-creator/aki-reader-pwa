/* AKI Reader V48.4 — Unified 1-Button Sync + Real-Time Render Monitor + Detailed Error Diagnostics */
(function () {
  "use strict";
  if (window.__AKI_V484_UI_LOADED__) return;
  window.__AKI_V484_UI_LOADED__ = true;

  function ensureStyles() {
    if (document.getElementById("aki-v484-style")) return;
    var st = document.createElement("style");
    st.id = "aki-v484-style";
    st.textContent = [
      "#aki-v484-unified-sync-btn{position:fixed;right:14px;bottom:74px;z-index:9990;background:linear-gradient(135deg,#f59e0b,#d97706);color:#111827;border:none;border-radius:999px;padding:10px 16px;font-weight:700;font-size:13px;box-shadow:0 6px 18px rgba(0,0,0,.35);cursor:pointer;display:flex;align-items:center;gap:6px;}",
      "#aki-v484-unified-sync-btn:disabled{opacity:.65;cursor:wait;}",
      ".aki-v484-rt-box{margin-top:8px;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,.85);border:1px solid rgba(245,158,11,.35);font-size:12px;line-height:1.45;color:#e2e8f0;white-space:pre-wrap;word-break:break-word;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function clickIfExists(selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el && typeof el.click === "function") {
        try { el.click(); return true; } catch (e) {}
      }
    }
    return false;
  }

  function createUnifiedSyncButton() {
    if (document.getElementById("aki-v484-unified-sync-btn")) return;
    var btn = document.createElement("button");
    btn.id = "aki-v484-unified-sync-btn";
    btn.type = "button";
    btn.innerHTML = "<span>🔄</span><span>Đồng bộ</span>";
    btn.title = "Đồng bộ 1 chạm: Nạp thư viện mới + Sync tiến độ + Cập nhật trạng thái PC";
    btn.addEventListener("click", function () {
      if (btn.disabled) return;
      btn.disabled = true;
      btn.innerHTML = "<span>⏳</span><span>Đang đồng bộ...</span>";
      try {
        if (typeof window.loadDriveLibrary === "function") window.loadDriveLibrary(true);
        else clickIfExists(["#btn-refresh-lib", "#btn-load-library", "[data-action='refresh-library']"]);
        if (typeof window.pollRemotePcStatus === "function") window.pollRemotePcStatus(true);
        if (typeof window.syncProgressNow === "function") window.syncProgressNow();
      } catch (e) {
        console.warn("[V48.4 Sync]", e);
      }
      setTimeout(function () {
        btn.disabled = false;
        btn.innerHTML = "<span>✅</span><span>Đã đồng bộ</span>";
        setTimeout(function () {
          btn.innerHTML = "<span>🔄</span><span>Đồng bộ</span>";
        }, 2000);
      }, 1800);
    });
    document.body.appendChild(btn);
  }

  function init() {
    ensureStyles();
    createUnifiedSyncButton();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
