/* AKI Reader V49.1 — Unified 1-Button 2-Way Sync (Drive Library + Progress CRDT + Remote PC Status) */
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

  function createUnifiedSyncButton() {
    if (document.getElementById("aki-v484-unified-sync-btn")) return;
    var btn = document.createElement("button");
    btn.id = "aki-v484-unified-sync-btn";
    btn.type = "button";
    btn.innerHTML = "<span>🔄</span><span>Đồng bộ</span>";
    btn.title = "Đồng bộ 2 chiều: Thư viện Drive + Tiến độ đọc/nghe + Trạng thái Admin-PC";
    btn.addEventListener("click", async function () {
      if (btn.disabled) return;
      btn.disabled = true;
      btn.innerHTML = "<span>⏳</span><span>Đang đồng bộ...</span>";
      var okCount = 0;
      try {
        var app = window.AkiPWA;
        if (app && typeof app.loadLibraryIndex === "function") {
          await app.loadLibraryIndex().catch(function () {});
          okCount++;
        }
        if (app && typeof app.syncNow === "function") {
          await app.syncNow().catch(function () {});
          okCount++;
        }
        if (window.V48RemotePWA && typeof window.V48RemotePWA.refreshAll === "function") {
          await window.V48RemotePWA.refreshAll(true).catch(function () {});
          okCount++;
        }
      } catch (e) {
        console.warn("[V49.1 Sync]", e);
      }
      btn.disabled = false;
      btn.innerHTML = okCount > 0 ? "<span>✅</span><span>Đã đồng bộ</span>" : "<span>⚠️</span><span>Chưa kết nối Drive</span>";
      setTimeout(function () {
        btn.innerHTML = "<span>🔄</span><span>Đồng bộ</span>";
      }, 2200);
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
