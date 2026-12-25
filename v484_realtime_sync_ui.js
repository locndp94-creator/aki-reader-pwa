/* AKI Reader V51.2 — True 1-Click Auto-Login All-Device Sync (Drive Auth + Library + Codex 100 Portraits + Voices + CRDT Progress + Remote PC + 5-Ch Prefetch) */
(function () {
  "use strict";
  if (window.__AKI_V484_UI_LOADED__) return;
  window.__AKI_V484_UI_LOADED__ = true;

  function ensureStyles() {
    if (document.getElementById("aki-v484-style")) return;
    var st = document.createElement("style");
    st.id = "aki-v484-style";
    st.textContent = [
      "#aki-v484-unified-sync-btn{background:linear-gradient(135deg,#f59e0b,#d97706);color:#111827;border:none;border-radius:999px;padding:6px 12px;font-weight:700;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;height:34px;}",
      "#aki-v484-unified-sync-btn:disabled{opacity:.72;cursor:wait;}",
      "@media(max-width:680px){#aki-v484-unified-sync-btn{padding:5px 9px;font-size:11.5px;height:32px;}}",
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
    btn.title = "1 chạm: tự đăng nhập Google Drive 5TB & đồng bộ tất cả (Chương + Bách khoa 100 ảnh NV + Giọng đọc + Tiến độ giữa PC/iPhone/Tablet)";
    btn.addEventListener("click", async function () {
      if (btn.disabled) return;
      btn.disabled = true;
      btn.innerHTML = "<span>⏳</span><span>Đang đồng bộ…</span>";
      var res = null;
      try {
        var app = window.AkiPWA;
        if (app && typeof app.oneClickFullSync === "function") {
          res = await app.oneClickFullSync(function (stageTxt) {
            btn.innerHTML = "<span>⏳</span><span>" + stageTxt + "</span>";
          });
        } else {
          if (app && typeof app.loadLibraryIndex === "function") await app.loadLibraryIndex().catch(function () {});
          if (app && typeof app.syncProgress === "function") await app.syncProgress("manual").catch(function () {});
          if (window.V48RemotePWA && typeof window.V48RemotePWA.refreshAll === "function") await window.V48RemotePWA.refreshAll(true).catch(function () {});
          res = { ok: true };
        }
      } catch (e) {
        console.warn("[V51.2 Sync]", e);
        res = { ok: false };
      }
      btn.disabled = false;
      btn.innerHTML = (res && res.ok)
        ? "<span>✅</span><span>Đã đồng bộ</span>"
        : "<span>🔐</span><span>Bấm để đăng nhập</span>";
      setTimeout(function () {
        btn.innerHTML = "<span>🔄</span><span>Đồng bộ</span>";
      }, 2800);
    });
    var host = document.querySelector(".pwa-actions");
    if (host) host.insertBefore(btn, host.firstChild);
    else document.body.appendChild(btn);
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
