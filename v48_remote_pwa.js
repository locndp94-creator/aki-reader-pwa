/* AKI Reader V48.0 REMOTE STUDIO — Cloud PWA Remote Control Bridge (Google Drive 5TB Command Mailbox · 0 Open Ports) */
(() => {
  "use strict";

  const PIN_HASH_KEY = "aki_v48_remote_pin_sha256";
  const CACHE_STATUS_KEY = "aki_v48_remote_status_cache";
  const CACHE_CATALOG_KEY = "aki_v48_remote_catalog_cache";
  const CACHE_QUEUE_KEY = "aki_v48_remote_queue_cache";
  const CODEX_HASHES_KEY = "aki_v483_codex_hashes";
  const PAGE_SIZE = 30;
  const ONLINE_WINDOW_SEC = 65;

  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function stripAccents(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  async function sha256Hex(text) {
    const enc = new TextEncoder().encode(String(text || ""));
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest("SHA-256", enc);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    throw new Error("Trình duyệt không hỗ trợ Web Crypto SHA-256");
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}p ${String(r).padStart(2, "0")}s` : `${r}s`;
  }

  function fmtTimeHHMM(iso) {
    const ms = Date.parse(iso || "");
    if (!Number.isFinite(ms)) return "--:--";
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function evaluatePcOnline(statusDoc, nowMs) {
    const now = Number(nowMs || Date.now());
    const iso = statusDoc && statusDoc.pc_online_at;
    const ts = Date.parse(iso || "");
    if (!Number.isFinite(ts)) {
      return { online: false, ageSec: Infinity, shortLabel: "⚫ PC Tắt", label: "⚫ Admin-PC Đang Tắt (chưa có tín hiệu)" };
    }
    const ageSec = Math.max(0, (now - ts) / 1000);
    const online = ageSec <= ONLINE_WINDOW_SEC;
    if (online) {
      const h = (statusDoc && statusDoc.health) || {};
      const gpuGb = h.gpu_vram_free_mb != null ? (Number(h.gpu_vram_free_mb) / 1024).toFixed(1) : null;
      const diskGb = h.disk_d_free_gb != null ? Number(h.disk_d_free_gb).toFixed(0) : null;
      const gpuTxt = gpuGb ? `GPU trống ${gpuGb} GB` : "GPU sẵn sàng";
      const diskTxt = diskGb ? `Ổ D: ${diskGb} GB` : "";
      const pcName = (statusDoc && statusDoc.pc_name) || "Admin-PC";
      return {
        online: true,
        ageSec,
        shortLabel: `🟢 ${pcName} Mở`,
        label: `🟢 ${pcName} Đang Mở · ${gpuTxt}${diskTxt ? " · " + diskTxt : ""}`,
      };
    }
    const pcName = (statusDoc && statusDoc.pc_name) || "Admin-PC";
    return {
      online: false,
      ageSec,
      shortLabel: "⚫ PC Tắt",
      label: `⚫ ${pcName} Đang Tắt (lần cuối ${fmtTimeHHMM(iso)})`,
    };
  }

  const V48RemotePWA = {
    statusDoc: null,
    catalogDoc: null,
    queueDoc: null,
    page: 1,
    pollTimer: null,
    _remoteFolderId: "",

    getPinHash() {
      return localStorage.getItem(PIN_HASH_KEY) || "";
    },

    async setPin(pinPlain) {
      const clean = String(pinPlain || "").trim();
      if (!/^\d{6}$/.test(clean)) {
        throw new Error("Mã PIN ghép đôi phải gồm đúng 6 chữ số.");
      }
      const h = await sha256Hex(clean);
      localStorage.setItem(PIN_HASH_KEY, h);
      this.renderPinState();
      return h;
    },

    clearPin() {
      localStorage.removeItem(PIN_HASH_KEY);
      this.renderPinState();
    },

    loadCached() {
      try { const s = localStorage.getItem(CACHE_STATUS_KEY); if (s) this.statusDoc = JSON.parse(s); } catch (_) {}
      try { const c = localStorage.getItem(CACHE_CATALOG_KEY); if (c) this.catalogDoc = JSON.parse(c); } catch (_) {}
      try { const q = localStorage.getItem(CACHE_QUEUE_KEY); if (q) this.queueDoc = JSON.parse(q); } catch (_) {}
    },

    async ensureRemoteFolderId() {
      if (this._remoteFolderId) return this._remoteFolderId;
      const app = window.AkiPWA;
      if (!app || !app.accessToken) return "";
      const q = encodeURIComponent(
        "name='remote' and mimeType='application/vnd.google-apps.folder' and trashed=false"
      );
      const r = await app.driveFetch(`/drive/v3/files?q=${q}&fields=files(id,name)`);
      if (r.ok) {
        const data = await r.json();
        if (data.files && data.files[0] && data.files[0].id) {
          this._remoteFolderId = data.files[0].id;
          return this._remoteFolderId;
        }
      }
      return "";
    },

    async downloadDriveJson(name) {
      const app = window.AkiPWA;
      if (!app || !app.accessToken) return null;
      const f = await app.findDriveFileByName(name);
      if (!f || !f.id) return null;
      const resp = await app.driveFetch(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`);
      if (!resp.ok) throw new Error(`Drive đọc ${name} HTTP ${resp.status}`);
      return resp.json();
    },

    async uploadDriveJson(name, obj) {
      const app = window.AkiPWA;
      if (!app || !app.accessToken) {
        throw new Error("Cần kết nối Google Drive trước khi gửi lệnh lên Admin-PC.");
      }
      const existing = await app.findDriveFileByName(name);
      const payload = JSON.stringify(obj, null, 2);
      if (existing && existing.id) {
        const r = await app.driveFetch(
          `/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media&fields=id`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json; charset=UTF-8" },
            body: payload,
          }
        );
        if (!r.ok) throw new Error(`Drive cập nhật ${name} HTTP ${r.status}`);
        return r.json();
      }
      const folderId = await this.ensureRemoteFolderId();
      const meta = { name, mimeType: "application/json" };
      if (folderId) meta.parents = [folderId];
      const boundary = "aki_v48_remote_" + Date.now();
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify(meta) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
        payload +
        `\r\n--${boundary}--`;
      const r = await app.driveFetch("/upload/drive/v3/files?uploadType=multipart&fields=id", {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body,
      });
      if (!r.ok) throw new Error(`Drive tạo ${name} HTTP ${r.status}`);
      return r.json();
    },

    async refreshAll(forceCatalog) {
      const app = window.AkiPWA;
      if (!app || !app.accessToken) {
        this.renderStatus();
        this.renderCatalog();
        this.renderRenderBookSelect();
        this.renderJobs();
        return;
      }
      try {
        const st = await this.downloadDriveJson("pc_status.json");
        if (st) {
          const prevHashes = JSON.parse(localStorage.getItem(CODEX_HASHES_KEY) || "{}");
          const nextHashes = (st.codex_hashes && typeof st.codex_hashes === "object") ? st.codex_hashes : {};
          const activeBid = (app.getActiveBookId ? app.getActiveBookId() : app.activeBookId) || "";
          const codexChanged = activeBid && nextHashes[activeBid] && nextHashes[activeBid] !== prevHashes[activeBid];
          this.statusDoc = st;
          try {
            localStorage.setItem(CACHE_STATUS_KEY, JSON.stringify(st));
            if (Object.keys(nextHashes).length) localStorage.setItem(CODEX_HASHES_KEY, JSON.stringify(nextHashes));
          } catch (_) {}
          if (codexChanged) {
            this.forceReloadCodexBypassCache().catch(() => {});
          }
        }
      } catch (e) {
        console.warn("v48 pc_status error:", e);
      }

      try {
        const prevIdsDone = new Set(
          ((this.queueDoc && this.queueDoc.commands) || [])
            .filter((x) => x.status === "completed")
            .map((x) => x.cmd_id)
        );
        const q = await this.downloadDriveJson("command_queue.json");
        if (q) {
          this.queueDoc = q;
          try { localStorage.setItem(CACHE_QUEUE_KEY, JSON.stringify(q)); } catch (_) {}
          const newlyDoneCodex = (q.commands || []).some(
            (x) =>
              x.status === "completed" &&
              !prevIdsDone.has(x.cmd_id) &&
              ["EDIT_CHARACTER_CODEX", "EDIT_WORLD_OR_PLOT", "GENERATE_CHARACTER_AVATAR", "ANALYZE_CODEX"].includes(x.type)
          );
          if (newlyDoneCodex) {
            this.forceReloadCodexBypassCache().catch(() => {});
          }
        }
      } catch (_) {}

      const needCat =
        forceCatalog ||
        !this.catalogDoc ||
        (this.statusDoc &&
          this.statusDoc.catalog_sha256 &&
          this.catalogDoc.catalog_sha256 !== this.statusDoc.catalog_sha256);
      if (needCat) {
        try {
          const cat = await this.downloadDriveJson("pc_epub_catalog.json");
          if (cat) {
            this.catalogDoc = cat;
            try { localStorage.setItem(CACHE_CATALOG_KEY, JSON.stringify(cat)); } catch (_) {}
          }
        } catch (e) {
          console.warn("v48 catalog error:", e);
        }
      }

      this.renderStatus();
      this.renderCatalog();
      this.renderRenderBookSelect();
      this.renderJobs();
    },

    async enqueueCommand(commandType, payload) {
      const app = window.AkiPWA;
      const pinHash = this.getPinHash();
      if (!pinHash) {
        app && app.toast("🔐 Hãy nhập Mã PIN 6 số từ App PC trước khi gửi lệnh!");
        app && app.switchTab("remote");
        document.getElementById("v48-rem-pin-input")?.focus();
        return null;
      }
      if (!app || !app.accessToken) {
        app && app.toast("☁ Hãy kết nối Google Drive trước khi điều khiển PC!");
        return null;
      }

      let queue = null;
      try {
        queue = await this.downloadDriveJson("command_queue.json");
      } catch (_) {}
      if (!queue || !Array.isArray(queue.commands)) {
        queue = { schema: "aki.v48.command_queue.v1", updated_at: "", commands: [] };
      }

      const cmdId = `cmd_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
      const cmd = {
        cmd_id: cmdId,
        type: commandType,
        pin_sha256: pinHash,
        requested_by_device: (app.cfg && app.cfg.deviceName) || "Mobile-PWA",
        created_at: new Date().toISOString(),
        status: "queued",
        payload: payload || {},
      };
      queue.commands.push(cmd);
      if (queue.commands.length > 60) {
        queue.commands = queue.commands.slice(-60);
      }
      queue.updated_at = new Date().toISOString();
      await this.uploadDriveJson("command_queue.json", queue);

      this.queueDoc = queue;
      try { localStorage.setItem(CACHE_QUEUE_KEY, JSON.stringify(queue)); } catch (_) {}
      this.renderJobs();
      app.toast(`🚀 Đã gửi lệnh ${commandType} lên Admin-PC!`);
      this.startPolling();
      return cmd;
    },

    renderPinState() {
      const hash = this.getPinHash();
      const badge = document.getElementById("v48-rem-pin-badge");
      const formRow = document.getElementById("v48-rem-pin-form");
      const pairedRow = document.getElementById("v48-rem-pin-paired");
      if (badge) {
        badge.textContent = hash ? "🔐 Đã ghép đôi PIN (SHA-256)" : "⚠ Chưa nhập PIN 6 số";
        badge.className = hash ? "v48-pill is-ok" : "v48-pill is-warn";
      }
      if (formRow) formRow.hidden = Boolean(hash);
      if (pairedRow) pairedRow.hidden = !hash;
    },

    renderStatus() {
      const info = evaluatePcOnline(this.statusDoc);
      const topPill = document.getElementById("pwa-pc-status-pill");
      if (topPill) {
        topPill.textContent = info.shortLabel || "⚫ PC Tắt";
        topPill.title = info.label;
        topPill.classList.toggle("is-online", info.online);
      }
      const banner = document.getElementById("v48-rem-status-text");
      if (banner) banner.textContent = info.label;
      const meta = document.getElementById("v48-rem-status-meta");
      if (meta && this.statusDoc) {
        const st = this.statusDoc;
        const h = st.health || {};
        const host = st.pc_name || "Admin-PC";
        const catCnt = Number(st.catalog_total_files || (this.catalogDoc && this.catalogDoc.total_files) || 0);
        const lockSt = h.gpu_lock_holder && h.gpu_lock_holder !== "IDLE" ? `🔒 GPU bận (${h.gpu_lock_holder})` : "🟢 GPU Rảnh";
        const ollamaSt = h.ollama_live ? "🟢 Qwen4-35B Live" : "⚪ Qwen4 nghỉ";
        meta.textContent = `${host} · ${lockSt} · ${ollamaSt} · Kho nguồn PC: ${catCnt} sách (.epub/.txt/.pdf) · Zero-Port Drive Mailbox`;
      }
      if (window.V48StudioParity && window.V48StudioParity.renderPcDoctor) {
        window.V48StudioParity.renderPcDoctor(this.statusDoc);
      }
    },

    renderCatalog() {
      const listEl = document.getElementById("v48-rem-catalog-list");
      const pagerEl = document.getElementById("v48-rem-catalog-pager");
      const subSel = document.getElementById("v48-rem-sub-filter");
      const summaryEl = document.getElementById("v48-rem-catalog-summary");
      if (!listEl) return;

      const items = (this.catalogDoc && Array.isArray(this.catalogDoc.items)) ? this.catalogDoc.items : [];
      if (subSel) {
        const curVal = subSel.value || "";
        const subs = Array.from(new Set(items.map((x) => x.subfolder || "(Thư mục gốc)"))).sort();
        if (subSel.options.length !== subs.length + 1) {
          subSel.innerHTML =
            `<option value="">Tất cả thư mục con (${subs.length})</option>` +
            subs.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
          subSel.value = curVal;
        }
      }

      const qRaw = (document.getElementById("v48-rem-search")?.value || "").trim();
      const qNorm = stripAccents(qRaw);
      const subFilter = subSel ? subSel.value : "";

      const filtered = items.filter((it) => {
        if (subFilter) {
          const itSub = it.subfolder || "(Thư mục gốc)";
          if (itSub !== subFilter) return false;
        }
        if (qNorm) {
          const hay = stripAccents(`${it.title_guess || ""} ${it.filename || ""} ${it.subfolder || ""}`);
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      });

      const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
      if (this.page > totalPages) this.page = totalPages;
      if (this.page < 1) this.page = 1;
      const startIdx = (this.page - 1) * PAGE_SIZE;
      const slice = filtered.slice(startIdx, startIdx + PAGE_SIZE);

      if (summaryEl) {
        summaryEl.textContent = items.length
          ? `Tìm thấy ${filtered.length} / ${items.length} sách trong D:\\AI\\Aki Reader\\Epub tổng hợp (Trang ${this.page}/${totalPages} · chỉ đọc metadata).`
          : "Chưa nạp danh mục Kho EPUB trên PC. Kết nối Google Drive và bấm ↻ Cập nhật PC.";
      }

      if (!slice.length) {
        listEl.innerHTML = `<div class="muted" style="padding:10px 0">Không có sách nào khớp bộ lọc.</div>`;
      } else {
        listEl.innerHTML = slice
          .map((it) => {
            const ext = String(it.ext || ".epub").replace(/^\./, "").toUpperCase();
            const imp = Boolean(it.imported_book_id);
            const sub = it.subfolder ? `📁 ${esc(it.subfolder)} · ` : "";
            return `
            <div class="v48-cat-row">
              <div class="v48-cat-main">
                <div class="v48-cat-title">${esc(it.title_guess || it.filename)}</div>
                <div class="v48-cat-meta">${sub}<span class="v48-ext">${esc(ext)}</span> · ${Number(it.size_mb || 0).toFixed(2)} MB ${imp ? '<span class="v48-pill is-ok">✓ Đã nhập</span>' : ""}</div>
              </div>
              <div class="v48-cat-act">
                ${
                  imp
                    ? `<button type="button" class="btn btn-secondary btn-sm" data-v48-open-book="${esc(it.imported_book_id)}">📖 Mở</button>`
                    : ""
                }
                <button type="button" class="btn btn-primary btn-sm" data-v48-import-folder="${esc(it.folder_id || "epub_tong_hop")}" data-v48-import-rel="${esc(it.rel_path)}" data-v48-import-title="${esc(it.title_guess || it.filename)}">📥 Nhập sách</button>
              </div>
            </div>`;
          })
          .join("");
      }

      if (pagerEl) {
        pagerEl.hidden = totalPages <= 1;
        pagerEl.innerHTML = `
          <button type="button" class="btn btn-ghost btn-sm" id="btn-v48-page-prev" ${this.page <= 1 ? "disabled" : ""}>← Trước</button>
          <span class="muted">Trang ${this.page} / ${totalPages}</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-v48-page-next" ${this.page >= totalPages ? "disabled" : ""}>Sau →</button>
        `;
        document.getElementById("btn-v48-page-prev")?.addEventListener("click", () => {
          this.page = Math.max(1, this.page - 1);
          this.renderCatalog();
        });
        document.getElementById("btn-v48-page-next")?.addEventListener("click", () => {
          this.page = Math.min(totalPages, this.page + 1);
          this.renderCatalog();
        });
      }
    },

    renderRenderBookSelect() {
      const sel = document.getElementById("v48-rem-book-select");
      if (!sel) return;
      const cur = sel.value;
      const byId = new Map();
      const stBooks = (this.statusDoc && Array.isArray(this.statusDoc.pc_library_books)) ? this.statusDoc.pc_library_books : [];
      stBooks.forEach((b) => {
        if (b && b.book_id) byId.set(b.book_id, b.title || b.book_id);
      });
      const libBooks = (window.AkiPWA && window.AkiPWA.libraryIndex && window.AkiPWA.libraryIndex.books) || [];
      libBooks.forEach((b) => {
        if (b && b.book_id && !byId.has(b.book_id)) byId.set(b.book_id, b.title || b.book_id);
      });
      if (!byId.size) {
        byId.set("21b54b0dc81a8978c29454a4078bd8b8ee6a02b18776d68228f3736d121d8c68", "Xích Tâm Tuần Thiên");
      }
      sel.innerHTML = Array.from(byId.entries())
        .map(([id, title]) => `<option value="${esc(id)}">${esc(title)}</option>`)
        .join("");
      if (cur && byId.has(cur)) sel.value = cur;
      else if (window.AkiPWA && window.AkiPWA.activeBookId && byId.has(window.AkiPWA.activeBookId)) {
        sel.value = window.AkiPWA.activeBookId;
      }
      const codexSel = document.getElementById("v48-rem-codex-book");
      if (codexSel) {
        const prevC = codexSel.value;
        codexSel.innerHTML = sel.innerHTML;
        if (prevC && byId.has(prevC)) codexSel.value = prevC;
      }
    },

    validateChapterRange() {
      const s = Number(document.getElementById("v48-rem-ch-start")?.value || 0);
      const e = Number(document.getElementById("v48-rem-ch-end")?.value || s);
      const warn = document.getElementById("v48-rem-immutable-warn");
      const btn = document.getElementById("btn-v48-rem-render");
      const lo = Math.min(s, e);
      const hi = Math.max(s, e);
      const hitsImmutable = hi >= 2470 && lo <= 2500;
      if (warn) {
        warn.hidden = !hitsImmutable;
        if (hitsImmutable) {
          warn.textContent = "🔒 Ch.2470..Ch.2500 bị KHÓA BẤT BIẾN (IMMUTABLE_DONE) — không được render đè! Hãy chọn từ Ch.2501 trở đi.";
        }
      }
      if (btn) btn.disabled = hitsImmutable || s <= 0;
      return !hitsImmutable && s > 0;
    },

    renderJobs() {
      const box = document.getElementById("v48-rem-active-job");
      const hist = document.getElementById("v48-rem-history");
      const st = this.statusDoc || {};
      const active = st.active_job;

      if (box) {
        if (active && (active.cmd_id || active.type)) {
          const pct = Math.max(0, Math.min(100, Number(active.percent || active.progress_pct || 0)));
          const stIdx = Number(active.stage_idx || 0);
          const stTot = Number(active.stage_total || 7);
          const elapsed = fmtDuration(active.elapsed_sec || 0);
          const eta = active.eta_sec != null && Number(active.eta_sec) > 0 ? fmtDuration(active.eta_sec) : "đang ước tính…";
          const chBadge = Array.isArray(active.chapters) && active.chapters.length ? ` · Ch.${active.chapters.join(",")}` : "";
          box.innerHTML = `
            <div class="v48-job-live">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <strong>⚡ ${esc(active.type || "JOB")} · ${esc(active.book_title || "")}${esc(chBadge)}</strong>
                <span class="v48-pill is-ok">Stage ${stIdx}/${stTot} · ${pct}%</span>
              </div>
              <div class="v48-progress-track"><div class="v48-progress-fill" style="width:${pct}%"></div></div>
              <div class="muted" style="font-size:12.5px">${esc(active.stage_name || "Đang xử lý trên Admin-PC…")} · Đã chạy: ${elapsed} · ETA: ${eta}</div>
              <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-v48-job-cancel" data-cmd-id="${esc(active.cmd_id || "")}">⏸ Tạm dừng / ✕ Hủy lệnh</button>
              </div>
            </div>
          `;
          document.getElementById("btn-v48-job-cancel")?.addEventListener("click", (ev) => {
            const cid = ev.currentTarget.getAttribute("data-cmd-id");
            this.enqueueCommand("CANCEL_OR_PAUSE_JOB", { target_cmd_id: cid });
          });
        } else {
          box.innerHTML = `<div class="muted" style="font-size:13px">Hiện chưa có tác vụ nào đang chạy trên Admin-PC.</div>`;
        }
      }

      if (hist) {
        const qCmds = (this.queueDoc && Array.isArray(this.queueDoc.commands)) ? this.queueDoc.commands.slice().reverse().slice(0, 12) : [];
        if (!qCmds.length) {
          hist.innerHTML = `<div class="muted" style="font-size:12.5px">Chưa có lịch sử lệnh từ xa.</div>`;
        } else {
          hist.innerHTML = qCmds
            .map((rc) => {
              const status = String(rc.status || "pending");
              const ok = status === "completed";
              const bad = status === "rejected" || status === "failed" || Boolean(rc.error_code);
              const pillCls = ok ? "is-ok" : bad ? "is-bad" : "is-warn";
              const statusLbl = rc.error_code ? `${status} (${rc.error_code})` : status;
              const pay = rc.payload || {};
              const desc = rc.error || (rc.result && rc.result.title ? `✓ ${rc.result.title} (${rc.result.chapters_count || 0} chương)` : (pay.book_title || pay.title || pay.rel_path || ""));
              let cta = "";
              if (ok && rc.type === "RENDER_CHAPTERS" && Array.isArray(rc.ready_chapters) && rc.ready_chapters.length) {
                const firstCh = Number(rc.ready_chapters[0]);
                cta = `<button type="button" class="btn btn-primary btn-sm" data-v48-dl-open-book="${esc(rc.ready_book_id || pay.book_id || "")}" data-v48-dl-open-ch="${firstCh}">⬇ Tải &amp; Mở ngay (Ch.${firstCh})</button>`;
              } else if (ok && rc.type === "IMPORT_PC_BOOK" && rc.ready_book_id) {
                cta = `<button type="button" class="btn btn-primary btn-sm" data-v48-open-book="${esc(rc.ready_book_id)}">📖 Mở đọc ngay</button>`;
              } else if (status === "interrupted_resumable") {
                cta = `<button type="button" class="btn btn-accent btn-sm" data-v48-resume-cmd="${esc(rc.cmd_id || "")}">▶ Chạy tiếp (từ Stage Checkpoint)</button>`;
              }
              return `
              <div class="v48-hist-row">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                  <strong>${esc(rc.type || "CMD")}</strong>
                  <span class="v48-pill ${pillCls}">${esc(statusLbl)}</span>
                </div>
                <div class="muted" style="font-size:12px;margin-top:3px">${esc(desc || "Đang chờ Admin-PC xử lý (≤ 15s)…")}</div>
                ${cta ? `<div style="margin-top:6px">${cta}</div>` : ""}
              </div>`;
            })
            .join("");
        }
      }
    },

    async forceReloadCodexBypassCache() {
      const app = window.AkiPWA;
      if (!app) return;
      try {
        const cache = await caches.open("aki-akichap-offline-v1");
        const keys = await cache.keys();
        for (const req of keys) {
          if (req.url.includes("codex_bundle")) await cache.delete(req);
        }
      } catch (_) {}
      if (typeof app.loadPwaCodex === "function") {
        await app.loadPwaCodex(true);
        app.toast("🔄 Đã tự động cập nhật Bách khoa & Avatar mới nhất từ Admin-PC!");
      }
    },

    async forceRefreshWebShellPreservingOpfs() {
      const app = window.AkiPWA;
      try {
        if ("caches" in window) {
          const names = await caches.keys();
          await Promise.all(
            names
              .filter((k) => k.startsWith("aki-pwa-shell-"))
              .map((k) => caches.delete(k))
          );
        }
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) {
            await reg.update().catch(() => {});
            await reg.unregister().catch(() => {});
          }
        }
        app && app.toast("🔄 Đã xóa cache giao diện cũ (giữ nguyên 100% truyện OPFS) — đang tải lại…");
        setTimeout(() => window.location.reload(), 650);
      } catch (e) {
        app && app.toast("Lỗi cập nhật shell: " + e.message);
      }
    },

    async openCompletedBook(bookId, chNum) {
      const app = window.AkiPWA;
      if (!app) return;
      app.toast("↻ Đang cập nhật thư viện mới nhất từ Google Drive…");
      try {
        await app.loadLibraryIndex();
      } catch (_) {}
      if (bookId) {
        const libBooks = (app.libraryIndex && app.libraryIndex.books) || [];
        const b = libBooks.find((x) => x.book_id === bookId);
        if (b && chNum) {
          const ch = (b.chapters || []).find((c) => Number(c.chapter_number) === Number(chNum));
          if (ch && app.openChapter) {
            await app.openChapter(b, ch, "cinema");
            return;
          }
        }
        if (app.selectBook) app.selectBook(bookId);
        app.switchTab(chNum ? "read" : "library");
      }
    },

    async triggerOneClickReadRender() {
      const app = window.AkiPWA;
      if (!app) return;
      const bookId = app.activeBookId || (app.activeChapterMeta && app.activeChapterMeta.book_id) || "";
      const bookTitle = app.activeBookTitle || (app.activeChapterMeta && app.activeChapterMeta.book_title) || bookId;
      const chNum = Number(app.activeReadChapterNum || (app.activeChapterMeta && app.activeChapterMeta.chapter_number) || 0);
      if (!bookId || chNum <= 0) {
        app.toast("Hãy mở một chương truyện trước khi gửi lệnh render lên PC.");
        return;
      }
      if (chNum >= 2470 && chNum <= 2500) {
        app.toast("🔒 Ch.2470..Ch.2500 bị khóa bất biến (IMMUTABLE_DONE) và đã có sẵn gói Cinema/Audio!");
        return;
      }
      const styleId = (window.V48StudioParity && window.V48StudioParity.selectedStyleId) || document.getElementById("v48-rem-style-select")?.value || "AUTO";
      const rawPanelsVal = document.getElementById("v48-rem-panels")?.value;
      const maxPanels = (rawPanelsVal === undefined || rawPanelsVal === "") ? 0 : Number(rawPanelsVal);
      const aspectRatio = document.getElementById("v48-rem-aspect")?.value || "3:2";
      const voiceMode = document.getElementById("v48-rem-voice-select")?.value || "voiceforge_v47_drama";
      await this.enqueueCommand("RENDER_CHAPTERS", {
        book_id: bookId,
        book_title: bookTitle,
        chapters: [chNum],
        style_id: styleId,
        style_mix: this.getCustomStyleMix ? this.getCustomStyleMix() : [],
        max_panels: maxPanels,
        panel_count: maxPanels,
        aspect_ratio: aspectRatio,
        voice_mode: voiceMode,
        skip_already_rendered: document.getElementById("v48-opt-skipdone") ? document.getElementById("v48-opt-skipdone").checked : true,
        enable_depth: document.getElementById("v48-opt-depth") ? document.getElementById("v48-opt-depth").checked : true,
        include_depth: document.getElementById("v48-opt-depth") ? document.getElementById("v48-opt-depth").checked : true,
        enable_vlm_qc: document.getElementById("v48-opt-vlm") ? document.getElementById("v48-opt-vlm").checked : true,
        enable_inner_dsp: document.getElementById("v48-opt-inner-dsp") ? document.getElementById("v48-opt-inner-dsp").checked : true,
        use_taste_profile: document.getElementById("v48-opt-taste") ? document.getElementById("v48-opt-taste").checked : true,
        apply_taste_profile: document.getElementById("v48-opt-taste") ? document.getElementById("v48-opt-taste").checked : true,
        full_chapter: document.getElementById("v48-opt-fullch") ? document.getElementById("v48-opt-fullch").checked : true,
        full_text_render: document.getElementById("v48-opt-fullch") ? document.getElementById("v48-opt-fullch").checked : true,
      });
    },

    startPolling() {
      if (this.pollTimer) return;
      this.pollTimer = setInterval(() => {
        const view = document.getElementById("pwa-view-remote");
        const visible = view && !view.hidden && !document.hidden;
        const hasActive = Boolean(this.statusDoc && this.statusDoc.active_job);
        if (visible || hasActive) {
          this.refreshAll(false);
        }
      }, 10000);
    },

    bindUI() {
      document.getElementById("pwa-pc-status-pill")?.addEventListener("click", () => {
        window.AkiPWA && window.AkiPWA.switchTab("remote");
      });
      document.getElementById("btn-open-remote-studio")?.addEventListener("click", () => {
        window.AkiPWA && window.AkiPWA.switchTab("remote");
      });
      document.getElementById("btn-v48-rem-refresh")?.addEventListener("click", () => {
        this.refreshAll(true);
      });
      document.getElementById("btn-v48-rem-pin-save")?.addEventListener("click", async () => {
        const inp = document.getElementById("v48-rem-pin-input");
        try {
          await this.setPin(inp ? inp.value : "");
          if (inp) inp.value = "";
          window.AkiPWA && window.AkiPWA.toast("🔐 Đã ghép đôi Remote Pair PIN (chỉ lưu SHA-256)!");
        } catch (e) {
          window.AkiPWA && window.AkiPWA.toast(e.message);
        }
      });
      document.getElementById("btn-v48-rem-pin-clear")?.addEventListener("click", () => {
        this.clearPin();
      });

      document.getElementById("v48-rem-search")?.addEventListener("input", () => {
        this.page = 1;
        this.renderCatalog();
      });
      document.getElementById("v48-rem-sub-filter")?.addEventListener("change", () => {
        this.page = 1;
        this.renderCatalog();
      });

      document.getElementById("v48-rem-catalog-list")?.addEventListener("click", (ev) => {
        const impBtn = ev.target.closest("[data-v48-import-rel]");
        if (impBtn) {
          const folderId = impBtn.getAttribute("data-v48-import-folder") || "epub_tong_hop";
          const relPath = impBtn.getAttribute("data-v48-import-rel") || "";
          const title = impBtn.getAttribute("data-v48-import-title") || relPath;
          const runCodex = Boolean(document.getElementById("v48-rem-import-codex")?.checked);
          this.enqueueCommand("IMPORT_PC_BOOK", {
            folder_id: folderId,
            rel_path: relPath,
            title: title,
            run_codex_first_10: runCodex,
          });
          return;
        }
        const openBtn = ev.target.closest("[data-v48-open-book]");
        if (openBtn) {
          this.openCompletedBook(openBtn.getAttribute("data-v48-open-book"), 0);
          return;
        }
        const resBtn = ev.target.closest("[data-v48-resume-cmd]");
        if (resBtn) {
          const oldId = resBtn.getAttribute("data-v48-resume-cmd");
          const qCmds = (this.queueDoc && this.queueDoc.commands) || [];
          const hit = qCmds.find((x) => x.cmd_id === oldId);
          if (hit && hit.type) {
            this.enqueueCommand(hit.type, Object.assign({}, hit.payload || {}, { resumed_from_cmd_id: oldId }));
          }
        }
      });

      document.getElementById("btn-v483-force-shell-refresh")?.addEventListener("click", () => {
        this.forceRefreshWebShellPreservingOpfs();
      });

      document.getElementById("v48-rem-history")?.addEventListener("click", (ev) => {
        const dlBtn = ev.target.closest("[data-v48-dl-open-ch]");
        if (dlBtn) {
          this.openCompletedBook(
            dlBtn.getAttribute("data-v48-dl-open-book"),
            Number(dlBtn.getAttribute("data-v48-dl-open-ch") || 0)
          );
          return;
        }
        const openBtn = ev.target.closest("[data-v48-open-book]");
        if (openBtn) {
          this.openCompletedBook(openBtn.getAttribute("data-v48-open-book"), 0);
          return;
        }
        const resBtn = ev.target.closest("[data-v48-resume-cmd]");
        if (resBtn) {
          const oldId = resBtn.getAttribute("data-v48-resume-cmd");
          const qCmds = (this.queueDoc && this.queueDoc.commands) || [];
          const hit = qCmds.find((x) => x.cmd_id === oldId);
          if (hit && hit.type) {
            this.enqueueCommand(hit.type, Object.assign({}, hit.payload || {}, { resumed_from_cmd_id: oldId }));
          }
        }
      });

      document.getElementById("btn-v483-force-shell-refresh")?.addEventListener("click", () => {
        this.forceRefreshWebShellPreservingOpfs();
      });

      document.getElementById("v48-rem-ch-start")?.addEventListener("input", () => this.validateChapterRange());
      document.getElementById("v48-rem-ch-end")?.addEventListener("input", () => this.validateChapterRange());

      document.querySelectorAll("[data-v491-tier]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const tier = Number(btn.getAttribute("data-v491-tier") || 5);
          const sEl = document.getElementById("v48-rem-ch-start");
          const eEl = document.getElementById("v48-rem-ch-end");
          let startCh = Number(sEl?.value || 2513);
          if (startCh >= 2470 && startCh <= 2500) {
            startCh = 2501;
            if (sEl) sEl.value = String(startCh);
          }
          let cnt = 0, cur = startCh, last = startCh;
          while (cnt < tier && cur < startCh + tier + 40) {
            if (!(cur >= 2470 && cur <= 2500)) { last = cur; cnt++; }
            cur++;
          }
          if (eEl) eEl.value = String(last);
          this.validateChapterRange();
        });
      });

      document.getElementById("btn-v48-rem-render")?.addEventListener("click", () => {
        const sel = document.getElementById("v48-rem-book-select");
        const bookId = sel?.value || "";
        const bookTitle = sel?.selectedOptions?.[0]?.textContent || bookId;
        const startCh = Number(document.getElementById("v48-rem-ch-start")?.value || 2513);
        const endCh = Number(document.getElementById("v48-rem-ch-end")?.value || startCh);
        const lo = Math.min(startCh, endCh);
        const hi = Math.max(startCh, endCh);
        const chs = [];
        for (let c = lo; c <= hi && chs.length < 200; c++) {
          if (c >= 2470 && c <= 2500) continue; // Auto-skip IMMUTABLE_DONE
          chs.push(c);
        }
        if (!chs.length) {
          window.AkiPWA && window.AkiPWA.toast("🔒 Toàn bộ dải chọn nằm trong Ch.2470..2500 (khóa bất biến)!");
          return;
        }
        let confirmLarge = false;
        if (chs.length >= 50) {
          confirmLarge = window.confirm(
            `Gate C: Bạn đang gửi lô lớn ${chs.length} chương (Ch.${chs[0]}..Ch.${chs[chs.length - 1]}). ` +
            `Quá trình chạy nhiều giờ và cần dung lượng ổ D / Drive đủ. Bạn chắc chắn muốn khởi chạy?`
          );
          if (!confirmLarge) return;
        }
        const styleId = (window.V48StudioParity && window.V48StudioParity.selectedStyleId) || document.getElementById("v48-rem-style-select")?.value || "AUTO";
        const rawPanelsVal = document.getElementById("v48-rem-panels")?.value;
        const maxPanels = (rawPanelsVal === undefined || rawPanelsVal === "") ? 0 : Number(rawPanelsVal);
        const aspectRatio = document.getElementById("v48-rem-aspect")?.value || "3:2";
        const voiceMode = document.getElementById("v48-rem-voice-select")?.value || "voiceforge_v47_drama";
        this.enqueueCommand("RENDER_CHAPTERS", {
          book_id: bookId,
          book_title: bookTitle,
          chapters: chs,
          confirm_large_batch: confirmLarge,
          style_id: styleId,
          style_mix: this.getCustomStyleMix ? this.getCustomStyleMix() : [],
          max_panels: maxPanels,
          panel_count: maxPanels,
          aspect_ratio: aspectRatio,
          voice_mode: voiceMode,
          skip_already_rendered: document.getElementById("v48-opt-skipdone") ? document.getElementById("v48-opt-skipdone").checked : true,
          enable_depth: document.getElementById("v48-opt-depth") ? document.getElementById("v48-opt-depth").checked : true,
          include_depth: document.getElementById("v48-opt-depth") ? document.getElementById("v48-opt-depth").checked : true,
          enable_vlm_qc: document.getElementById("v48-opt-vlm") ? document.getElementById("v48-opt-vlm").checked : true,
          enable_inner_dsp: document.getElementById("v48-opt-inner-dsp") ? document.getElementById("v48-opt-inner-dsp").checked : true,
          use_taste_profile: document.getElementById("v48-opt-taste") ? document.getElementById("v48-opt-taste").checked : true,
          apply_taste_profile: document.getElementById("v48-opt-taste") ? document.getElementById("v48-opt-taste").checked : true,
          full_chapter: document.getElementById("v48-opt-fullch") ? document.getElementById("v48-opt-fullch").checked : true,
          full_text_render: document.getElementById("v48-opt-fullch") ? document.getElementById("v48-opt-fullch").checked : true,
        });
      });

      document.getElementById("btn-pwa-read-remote-render")?.addEventListener("click", () => {
        this.triggerOneClickReadRender();
      });

      document.querySelectorAll('[data-tab="remote"]').forEach((b) => {
        b.addEventListener("click", () => {
          this.refreshAll(false);
          this.startPolling();
        });
      });

      this.initStyleMixBuilder();
    },

    styleMixRows: [
      { style_id: "S11_INDIE_25D_BACK_TO_THE_DAWN", pct: 50 },
      { style_id: "S10_INDIE_HD2D_OCTOPATH_WUXIA", pct: 22 },
      { style_id: "AUTO_3D_ADAPTIVE", pct: 28 },
    ],

    getCustomStyleMix() {
      const cb = document.getElementById("v53-pwa-mix-on");
      if (cb && !cb.checked) return [];
      return (this.styleMixRows || [])
        .filter((r) => r && r.style_id && Number(r.pct) > 0)
        .map((r) => ({ style_id: r.style_id, pct: Number(r.pct) }));
    },

    renderStyleMixRows() {
      const box = document.getElementById("v53-pwa-mix-rows");
      const totEl = document.getElementById("v53-pwa-mix-total");
      const cb = document.getElementById("v53-pwa-mix-on");
      if (!box) return;
      const enabled = !cb || cb.checked;
      box.style.display = enabled ? "flex" : "none";
      const opts = [
        { id: "S11_INDIE_25D_BACK_TO_THE_DAWN", label: "⭐ 2.5D Back To The Dawn (Pixel Sắc Nét)" },
        { id: "S10_INDIE_HD2D_OCTOPATH_WUXIA", label: "🎮 2D Octopath / Dật Kiếm Phong Vân Quyết" },
        { id: "AUTO_3D_ADAPTIVE", label: "🎬 3D Trưởng Thành Tự Động (Pastel / Vụ Sơn / UE5 / Noir / Dark)" },
        { id: "S16_INDIE_TREE_OF_SAVIOR_PAINTERLY", label: "🌸 3D Cổ Tích Sơn Dầu Pastel (Tree of Savior)" },
        { id: "S02_FOG_HILL_BRUSH_ACTION", label: "🔥 3D Donghua Nét Cọ Bùng Nổ (Vụ Sơn Ngũ Hành)" },
        { id: "S21_AAA_UE5_WUXIA_PHOTOREAL", label: "🏔 3D UE5 Wuxia Trưởng Thành" },
        { id: "S22_AAA_PHANTOM_BLADE_NOIR", label: "🌧 3D Phantom Blade Noir Đêm Mưa" },
        { id: "S24_AAA_ARCANE_PAINTERLY", label: "🖌 3D Blue Eye / Arcane Painterly" },
        { id: "S27_AAA_SOULSLIKE_DARK_XIANXIA", label: "⚔ 3D Dark Fantasy U Tối" },
      ];
      const catStyles = (window.V48StudioParity && window.V48StudioParity.styles) || [];
      catStyles.forEach((s) => {
        if (s && s.id && !opts.some((o) => o.id === s.id)) {
          opts.push({ id: s.id, label: `${s.code || ""} · ${s.name_vi || s.id}` });
        }
      });
      const sum = this.styleMixRows.reduce((a, r) => a + (Number(r.pct) || 0), 0);
      if (totEl) {
        totEl.textContent = enabled ? `Tổng: ${sum}% (tự chuẩn hóa 100%)` : "Đang dùng 1 phong cách đơn";
        totEl.style.color = enabled && sum === 100 ? "#6ee7b7" : "#fbbf24";
      }
      box.innerHTML = this.styleMixRows
        .map((row, idx) => {
          const sel = opts
            .map((o) => `<option value="${esc(o.id)}"${o.id === row.style_id ? " selected" : ""}>${esc(o.label)}</option>`)
            .join("");
          return `<div style="display:flex;gap:6px;align-items:center">
            <select class="pwa-select" data-v53-mix-sel="${idx}" style="flex:1;min-width:0;font-size:12px">${sel}</select>
            <input type="number" class="pwa-input" data-v53-mix-pct="${idx}" min="5" max="100" step="5" value="${Number(row.pct) || 0}" style="width:68px;text-align:center;font-size:12px">
            <span style="font-size:12px">%</span>
            <button type="button" class="btn btn-secondary btn-sm" data-v53-mix-del="${idx}">✕</button>
          </div>`;
        })
        .join("");
      box.querySelectorAll("[data-v53-mix-sel]").forEach((el) => {
        el.addEventListener("change", () => {
          this.styleMixRows[Number(el.getAttribute("data-v53-mix-sel"))].style_id = el.value;
          try { localStorage.setItem("aki_v53_style_mix", JSON.stringify(this.styleMixRows)); } catch (_) {}
        });
      });
      box.querySelectorAll("[data-v53-mix-pct]").forEach((el) => {
        el.addEventListener("input", () => {
          this.styleMixRows[Number(el.getAttribute("data-v53-mix-pct"))].pct = Math.max(0, Math.min(100, Number(el.value) || 0));
          const s2 = this.styleMixRows.reduce((a, r) => a + (Number(r.pct) || 0), 0);
          if (totEl) { totEl.textContent = `Tổng: ${s2}% (tự chuẩn hóa 100%)`; totEl.style.color = s2 === 100 ? "#6ee7b7" : "#fbbf24"; }
          try { localStorage.setItem("aki_v53_style_mix", JSON.stringify(this.styleMixRows)); } catch (_) {}
        });
      });
      box.querySelectorAll("[data-v53-mix-del]").forEach((el) => {
        el.addEventListener("click", () => {
          if (this.styleMixRows.length > 1) {
            this.styleMixRows.splice(Number(el.getAttribute("data-v53-mix-del")), 1);
            this.renderStyleMixRows();
          }
        });
      });
    },

    initStyleMixBuilder() {
      try {
        const saved = JSON.parse(localStorage.getItem("aki_v53_style_mix") || "null");
        if (Array.isArray(saved) && saved.length) this.styleMixRows = saved;
      } catch (_) {}
      const cb = document.getElementById("v53-pwa-mix-on");
      cb?.addEventListener("change", () => this.renderStyleMixRows());
      document.getElementById("btn-v53-mix-default")?.addEventListener("click", () => {
        if (cb) cb.checked = true;
        this.styleMixRows = [
          { style_id: "S11_INDIE_25D_BACK_TO_THE_DAWN", pct: 50 },
          { style_id: "S10_INDIE_HD2D_OCTOPATH_WUXIA", pct: 22 },
          { style_id: "AUTO_3D_ADAPTIVE", pct: 28 },
        ];
        this.renderStyleMixRows();
      });
      document.getElementById("btn-v53-mix-pixel")?.addEventListener("click", () => {
        if (cb) cb.checked = true;
        this.styleMixRows = [
          { style_id: "S11_INDIE_25D_BACK_TO_THE_DAWN", pct: 70 },
          { style_id: "S10_INDIE_HD2D_OCTOPATH_WUXIA", pct: 30 },
        ];
        this.renderStyleMixRows();
      });
      document.getElementById("btn-v53-mix-action")?.addEventListener("click", () => {
        if (cb) cb.checked = true;
        this.styleMixRows = [
          { style_id: "S11_INDIE_25D_BACK_TO_THE_DAWN", pct: 50 },
          { style_id: "S02_FOG_HILL_BRUSH_ACTION", pct: 30 },
          { style_id: "S16_INDIE_TREE_OF_SAVIOR_PAINTERLY", pct: 20 },
        ];
        this.renderStyleMixRows();
      });
      document.getElementById("btn-v53-mix-add")?.addEventListener("click", () => {
        if (cb) cb.checked = true;
        this.styleMixRows.push({ style_id: "S22_AAA_PHANTOM_BLADE_NOIR", pct: 15 });
        this.renderStyleMixRows();
      });
      this.renderStyleMixRows();
    },

    init() {
      this.loadCached();
      this.renderPinState();
      this.renderStatus();
      this.renderCatalog();
      this.renderRenderBookSelect();
      this.renderJobs();
      this.validateChapterRange();
      this.bindUI();
      setTimeout(() => this.refreshAll(false), 1200);
      this.startPolling();
    },
  };

  window.V48RemotePWA = V48RemotePWA;
  window.V48EvaluatePcOnline = evaluatePcOnline;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => V48RemotePWA.init());
  } else {
    V48RemotePWA.init();
  }
})();
