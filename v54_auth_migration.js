/* AKI Reader V54.0C [M08] — Same-Origin Cloudflare OAuth Broker Client + GIS LocalStorage Fallback + 1-Click Migration Export/Import */
(function (global) {
  "use strict";

  const EXPORT_KEYS = [
    "aki_pwa_cfg",
    "aki_pwa_progress_v3",
    "aki_pwa_rate",
    "aki_pwa_theme",
    "aki_pwa_read_font",
    "aki_pwa_read_size",
    "aki_pwa_read_align",
    "aki_pwa_sleep_mark",
    "aki_v54_art_cover",
    "aki_v54_ambient_blur",
    "aki_v54_audio_only",
    "aki_v46_device_prefs",
    "aki_v50_voice_ratings_100",
    "aki_v53_style_mix"
  ];

  const AkiV54Auth = {
    brokerAvailable: false,
    brokerConfigured: false,
    ownerEmail: "",
    currentDeviceId: "",
    _inited: false,

    async init() {
      if (this._inited) return;
      this._inited = true;

      this.injectSettingsControls();
      this.upgradeGisFallbackStorage();
      await this.detectAndHydrateBroker();
    },

    getApp() {
      return global.AkiPWA || global.AkiCloudPWA || null;
    },

    // Upgrade GIS fallback from sessionStorage -> localStorage + login_hint so even fallback stops wiping on tab close!
    upgradeGisFallbackStorage() {
      const app = this.getApp();
      if (!app) return;
      try {
        const lsTok = localStorage.getItem("aki_pwa_drive_token_ls") || "";
        const lsExp = Number(localStorage.getItem("aki_pwa_drive_exp_ls") || 0);
        if (!app.accessToken && lsTok && lsExp > Date.now() + 60_000) {
          app.accessToken = lsTok;
          sessionStorage.setItem("aki_pwa_drive_token", lsTok);
          sessionStorage.setItem("aki_pwa_drive_exp", String(lsExp));
          app.updateNetPill?.("☁ Drive Online", false);
        }
      } catch (_) {}

      // Wrap connectGoogleDrive to prefer Same-Origin Cloudflare Broker when available
      if (typeof app.connectGoogleDrive === "function" && !app._v54AuthWrapped) {
        const origConnect = app.connectGoogleDrive.bind(app);
        app._v54AuthWrapped = true;
        app.connectGoogleDrive = async (opts) => {
          if (this.brokerAvailable && this.brokerConfigured) {
            const silentOk = await this.mintTokenFromBroker(Boolean(opts && opts.skipPostActions));
            if (silentOk) return true;
            // Redirect user cleanly through Same-Origin Authorization Code + PKCE login!
            const dev = encodeURIComponent((app.cfg && app.cfg.deviceName) || "Mobile-Browser");
            window.location.href = `/api/auth/login?device=${dev}`;
            return false;
          }
          const ok = await origConnect(opts);
          if (ok && app.accessToken) {
            try {
              const exp = sessionStorage.getItem("aki_pwa_drive_exp") || String(Date.now() + 3400_000);
              localStorage.setItem("aki_pwa_drive_token_ls", app.accessToken);
              localStorage.setItem("aki_pwa_drive_exp_ls", exp);
            } catch (_) {}
          }
          return ok;
        };
      }
    },

    async detectAndHydrateBroker() {
      const stEl = document.getElementById("v54-broker-status");
      const showStaticFallback = () => {
        if (stEl) {
          stEl.textContent = "ℹ Đang chạy trên origin tĩnh (github.io · GIS Fallback). Bấm nút Mở bản Cloudflare mới ở đầu trang Thư viện để dùng Đăng nhập 1 lần lâu dài.";
        }
        if (window.location.hostname === "locndp94-creator.github.io") {
          const ban = document.getElementById("pwa-legacy-origin-banner");
          if (ban) ban.hidden = false;
          // V54.5 Track C.3: Prominent red origin migration alert bar at top of legacy github.io PWA
          if (!document.getElementById("v545-legacy-red-bar")) {
            const bar = document.createElement("div");
            bar.id = "v545-legacy-red-bar";
            bar.style.cssText = "background:#991b1b;color:#fff;padding:10px 14px;font-size:12.5px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border-bottom:2px solid #fca5a5;";
            bar.innerHTML = '<span>⚠ <strong>Bạn đang mở bản cũ github.io</strong> (dễ lệch OPFS &amp; không giữ phiên 180 ngày). Hãy chuyển sang bản chuẩn <code>workers.dev</code>!</span>' +
              '<span style="display:flex;gap:6px"><button type="button" id="btn-v545-export-go" style="background:#fbbf24;color:#111827;border:none;border-radius:8px;padding:6px 10px;font-weight:700;cursor:pointer">⬇ Xuất dữ liệu &amp; Mở workers.dev</button></span>';
            document.body.insertBefore(bar, document.body.firstChild);
            bar.querySelector("#btn-v545-export-go")?.addEventListener("click", () => {
              this.exportMigrationBundle();
              window.setTimeout(() => { window.location.href = "https://aki-reader-pwa.aki-reader-cloud-auth-broker.workers.dev/"; }, 650);
            });
          }
        }
      };
      try {
        const r = await fetch("/api/auth/health", { cache: "no-store" });
        if (!r.ok) { showStaticFallback(); return; }
        const ct = r.headers.get("content-type") || "";
        if (!ct.includes("application/json")) { showStaticFallback(); return; }
        const h = await r.json();
        if (h && h.broker === "cloudflare_worker_do_sqlite") {
          this.brokerAvailable = true;
          this.brokerConfigured = Boolean(h.configured);
          if (stEl) {
            stEl.textContent = this.brokerConfigured
              ? "✓ Same-Origin OAuth Broker (Cloudflare DO SQLite · $0) đang hoạt động — Đăng nhập 1 lần dùng nhiều tháng."
              : "⚠ OAuth Broker đã deploy nhưng chưa cấu hình Worker Secrets (đang chạy GIS Fallback).";
          }
          const loginBtn = document.getElementById("btn-v54-broker-login");
          const devBox = document.getElementById("v54-broker-devices-wrap");
          if (loginBtn) loginBtn.hidden = !this.brokerConfigured;
          if (this.brokerConfigured) {
            const ok = await this.mintTokenFromBroker(false);
            if (ok && devBox) {
              devBox.hidden = false;
              await this.refreshDevicesList();
            }
          }
          // Show any auth redirect feedback
          const usp = new URLSearchParams(window.location.search);
          if (usp.get("auth") === "ok") {
            this.getApp()?.toast?.("✅ Đã ghép đôi thiết bị lâu dài thành công (Same-Origin HttpOnly Cookie)!");
            window.history.replaceState({}, "", window.location.pathname);
          } else if (usp.get("auth_err")) {
            this.getApp()?.toast?.(`⚠ Lỗi đăng nhập OAuth Broker: ${usp.get("auth_err")}`);
            window.history.replaceState({}, "", window.location.pathname);
          }
        } else {
          showStaticFallback();
        }
      } catch (_) {
        showStaticFallback();
      }
    },

    async mintTokenFromBroker(skipPostActions) {
      const app = this.getApp();
      try {
        const r = await fetch("/api/auth/token", {
          method: "POST",
          credentials: "same-origin",
          headers: { "X-AKI-Auth": "1" },
        });
        const data = await r.json().catch(() => ({}));
        if (r.ok && data.ok && data.access_token) {
          this.ownerEmail = data.owner_email || "";
          this.currentDeviceId = data.device_id || "";
          if (app) {
            app.accessToken = data.access_token;
            const expMs = Date.now() + Math.max(120, Number(data.expires_in || 3000) - 60) * 1000;
            try {
              sessionStorage.setItem("aki_pwa_drive_token", data.access_token);
              sessionStorage.setItem("aki_pwa_drive_exp", String(expMs));
            } catch (_) {}
            app.updateNetPill?.("☁ Drive Online (Auto)", false);
            const cloudStatus = document.getElementById("pwa-cloud-status");
            const okText = `✓ Cloudflare OAuth Broker hoạt động (${this.ownerEmail || "drive.file"}) · Tự làm mới phiên 180 ngày.`;
            if (cloudStatus) cloudStatus.textContent = okText;
            const syncStatus = document.getElementById("pwa-sync-status");
            if (syncStatus) syncStatus.textContent = okText;
            if (!skipPostActions && !this._postBootLoaded) {
              this._postBootLoaded = true;
              if (global.AkiV545 && typeof global.AkiV545.onAuthReady === "function") {
                await global.AkiV545.onAuthReady().catch(() => {});
              } else {
                await app.loadLibraryIndex?.().catch(() => {});
                await app.syncProgress?.("broker_auto").catch(() => {});
              }
            }
          }
          // Schedule silent auto-refresh 3 minutes before expiry (0 popups!)
          window.clearTimeout(this._refreshTimer);
          const nextMs = Math.max(60_000, (Number(data.expires_in || 3000) - 180) * 1000);
          this._refreshTimer = window.setTimeout(() => this.mintTokenFromBroker(true), nextMs);
          return true;
        }
        if (data.code === "INVALID_GRANT_RELOGIN") {
          app?.toast?.("🔒 Phiên Google đã hết hiệu lực — bấm Đăng nhập 1 lần trong tab Drive để cấp lại.");
        }
        return false;
      } catch (_) {
        return false;
      }
    },

    async refreshDevicesList() {
      const listEl = document.getElementById("v54-broker-devices-list");
      if (!listEl || !this.brokerAvailable) return;
      try {
        const r = await fetch("/api/auth/devices", { credentials: "same-origin" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.ok) return;
        listEl.innerHTML = "";
        (d.devices || []).forEach((dev) => {
          const row = document.createElement("div");
          row.className = "cached-row";
          const left = document.createElement("div");
          const dtStr = new Date(Number(dev.last_seen_at || 0)).toLocaleString("vi-VN");
          left.innerHTML = `<strong>${dev.device_name}${dev.is_current ? " (Thiết bị này)" : ""}</strong><div class="muted" style="font-size:11.5px">Hoạt động: ${dtStr}</div>`;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn-ghost btn-sm";
          btn.textContent = "🚫 Thu hồi";
          btn.addEventListener("click", () => this.revokeDevice(dev.device_id, false));
          row.append(left, btn);
          listEl.appendChild(row);
        });
      } catch (_) {}
    },

    async revokeDevice(deviceId, all) {
      try {
        const r = await fetch("/api/auth/revoke", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-AKI-Auth": "1" },
          body: JSON.stringify({ device_id: deviceId, all: Boolean(all) }),
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.ok) {
          this.getApp()?.toast?.(all ? "✓ Đã thu hồi toàn bộ thiết bị!" : "✓ Đã thu hồi thiết bị đã chọn.");
          if (d.cleared_self) {
            const app = this.getApp();
            if (app) { app.accessToken = ""; app.updateNetPill?.("🔒 Đã đăng xuất", true); }
            sessionStorage.removeItem("aki_pwa_drive_token");
            localStorage.removeItem("aki_pwa_drive_token_ls");
            const devBox = document.getElementById("v54-broker-devices-wrap");
            if (devBox) devBox.hidden = true;
          } else {
            await this.refreshDevicesList();
          }
        }
      } catch (e) {
        this.getApp()?.toast?.("Lỗi thu hồi thiết bị: " + e.message);
      }
    },

    // === 1-Click Migration Export / Import (github.io <-> Cloudflare Same-Origin) ===
    exportMigrationBundle() {
      const payload = {
        schema: "aki.v54.migration_bundle.v1",
        exported_at: new Date().toISOString(),
        source_origin: window.location.origin,
        storage: {},
      };
      for (const k of EXPORT_KEYS) {
        const v = localStorage.getItem(k);
        if (v !== null) payload.storage[k] = v;
      }
      // Include any extra aki_* preference keys except raw tokens
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith("aki_")) continue;
        if (k.includes("token") || k.includes("secret")) continue;
        if (!(k in payload.storage)) payload.storage[k] = localStorage.getItem(k);
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aki_reader_migration_v54_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.getApp()?.toast?.(`✓ Đã xuất ${Object.keys(payload.storage).length} mục tiến độ & cài đặt!`);
    },

    async importMigrationFile(file) {
      if (!file) return;
      try {
        const txt = await file.text();
        const doc = JSON.parse(txt);
        if (!doc || doc.schema !== "aki.v54.migration_bundle.v1" || typeof doc.storage !== "object") {
          throw new Error("Tệp không đúng chuẩn aki.v54.migration_bundle.v1");
        }
        let count = 0;
        for (const [k, v] of Object.entries(doc.storage)) {
          if (!k.startsWith("aki_") || k.includes("token") || k.includes("secret")) continue;
          if (typeof v === "string") {
            localStorage.setItem(k, v);
            count++;
          }
        }
        this.getApp()?.toast?.(`✅ Đã nhập ${count} mục tiến độ & cài đặt! Đang tải lại giao diện…`);
        window.setTimeout(() => window.location.reload(), 900);
      } catch (e) {
        this.getApp()?.toast?.("Lỗi nhập gói di chuyển: " + e.message);
      }
    },

    injectSettingsControls() {
      const cloudView = document.querySelector("#pwa-view-cloud .container");
      if (!cloudView || document.getElementById("v54-auth-migration-card")) return;
      const card = document.createElement("div");
      card.className = "settings-card";
      card.id = "v54-auth-migration-card";
      card.innerHTML = `
        <h3>🔐 Đăng Nhập 1 Lần (Cloudflare Same-Origin) &amp; Di Chuyển Dữ Liệu</h3>
        <p class="muted" id="v54-broker-status">Đang kiểm tra Same-Origin OAuth Broker…</p>
        <div class="hero-btns">
          <button type="button" class="btn btn-primary btn-sm" id="btn-v54-broker-login" hidden>🔐 Đăng nhập 1 lần (Giữ phiên 180 ngày)</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-v54-export-mig">⬇ Xuất gói di chuyển (1 chạm)</button>
          <button type="button" class="btn btn-accent btn-sm" id="btn-v54-import-mig">⬆ Nhập gói di chuyển</button>
          <input type="file" id="inp-v54-import-mig" accept="application/json,.json" hidden>
        </div>
        <div id="v54-broker-devices-wrap" hidden style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
            <strong>📱 Thiết bị đã ghép đôi (Same-Origin HttpOnly)</strong>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-v54-revoke-all">🚫 Thu hồi tất cả</button>
          </div>
          <div id="v54-broker-devices-list" class="cached-list"></div>
        </div>
      `;
      cloudView.insertBefore(card, cloudView.children[1] || null);

      document.getElementById("btn-v54-broker-login")?.addEventListener("click", () => {
        const dev = encodeURIComponent((this.getApp()?.cfg?.deviceName) || "Mobile-Browser");
        window.location.href = `/api/auth/login?device=${dev}`;
      });
      document.getElementById("btn-v54-revoke-all")?.addEventListener("click", () => this.revokeDevice("", true));
      document.getElementById("btn-v54-export-mig")?.addEventListener("click", () => this.exportMigrationBundle());
      const inp = document.getElementById("inp-v54-import-mig");
      document.getElementById("btn-v54-import-mig")?.addEventListener("click", () => inp?.click());
      inp?.addEventListener("change", () => {
        if (inp.files && inp.files[0]) this.importMigrationFile(inp.files[0]);
        inp.value = "";
      });
    },
  };

  global.AkiV54Auth = AkiV54Auth;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => AkiV54Auth.init());
  } else {
    AkiV54Auth.init();
  }
})(window);
