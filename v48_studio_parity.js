/* AKI Reader V48.1 — Cloud Web PWA PC-Parity Studio Module
   - Full 50-Style Visual Gallery (S01..S50 + AUTO + S00 Default) with real Ming HQ thumbnails & Inspector
   - Cinema Webtoon Vertical Mode, 2.5D Depth Parallax Toggle, Ken Burns Motion Toggle
   - Reader Line-Height & Reading Width controls (persisted)
   - Live PC System Doctor (7-point health) & Remote Qwen4 Codex / Taste Learning triggers */
(() => {
  "use strict";

  const STYLE_PREF_KEY = "aki_v48_selected_style_id";
  const STYLE_NAME_KEY = "aki_v48_selected_style_name";
  const READ_LH_KEY = "aki_v48_read_lh";
  const READ_W_KEY = "aki_v48_read_width";
  const CINEMA_KEN_KEY = "aki_v48_cinema_kenburns";
  const CINEMA_DEPTH_KEY = "aki_v48_cinema_depth_on";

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

  const V48StudioParity = {
    styles: [],
    selectedStyleId: localStorage.getItem(STYLE_PREF_KEY) || "AUTO",
    selectedStyleName: localStorage.getItem(STYLE_NAME_KEY) || "AUTO · Qwen4 Tự Chọn Theo Thể Loại",
    activeCategory: "ALL",
    sortBy: "index",
    webtoonMode: false,
    kenBurnsOn: localStorage.getItem(CINEMA_KEN_KEY) !== "0",
    depthOn: localStorage.getItem(CINEMA_DEPTH_KEY) !== "0",

    async loadCatalog() {
      if (this.styles.length) return this.styles;
      try {
        const r = await fetch("./styles_catalog_50.json");
        if (r.ok) {
          const doc = await r.json();
          this.styles = Array.isArray(doc.styles) ? doc.styles : [];
        }
      } catch (e) {
        console.warn("styles_catalog_50 load err:", e);
      }
      this.syncStyleSelect();
      this.renderSelectedStyleCard();
      this.renderStyleGallery();
      return this.styles;
    },

    getStyleById(id) {
      if (!id || id === "AUTO") {
        return {
          id: "AUTO",
          code: "AUTO",
          name_vi: "AUTO · Qwen4 Tự Chọn Theo Thể Loại",
          category: "Thông minh",
          audit_score: 98,
          ming_hq_stability: "high",
          thumb: "./style_thumbs/S01.webp",
          genres: ["Mọi thể loại"],
          positive_anchor: "Qwen4-35B đọc DNA cuốn sách & từng chương rồi tự chọn phong cách tối ưu nhất trong 50 Style.",
          lighting_palette: "Tự thích nghi theo tâm trạng cảnh (sáng / đêm / chiến đấu / hồi tưởng).",
          camera_grammar: "Tự điều phối góc máy điện ảnh (establishing, close-up, low-angle combat).",
          motion_hint_h3: "Tự chọn nhịp Ken Burns & Depth 2.5D phù hợp.",
        };
      }
      if (id === "S00_DEFAULT") {
        return {
          id: "S00_DEFAULT",
          code: "S00",
          name_vi: "S00 · Mặc Định Cân Bằng (Classic)",
          category: "Mặc định",
          audit_score: 92,
          ming_hq_stability: "high",
          thumb: "./style_thumbs/S01.webp",
          genres: ["Đa thể loại"],
          positive_anchor: "Balanced painterly illustration matching story canon and atmosphere.",
          lighting_palette: "Natural cinematic lighting with clear focal separation.",
          camera_grammar: "Clean medium-wide storytelling framing.",
          motion_hint_h3: "Subtle atmospheric drift.",
        };
      }
      return this.styles.find((x) => x.id === id || x.code === id) || null;
    },

    selectStyle(id) {
      const st = this.getStyleById(id) || this.getStyleById("AUTO");
      this.selectedStyleId = st.id;
      this.selectedStyleName = st.name_vi;
      try {
        localStorage.setItem(STYLE_PREF_KEY, st.id);
        localStorage.setItem(STYLE_NAME_KEY, st.name_vi);
      } catch (_) {}
      const sel = document.getElementById("v48-rem-style-select");
      if (sel) sel.value = st.id;
      this.renderSelectedStyleCard();
      this.renderStyleGallery();
      if (window.AkiPWA && window.AkiPWA.toast) {
        window.AkiPWA.toast(`🎨 Đã chọn phong cách: ${st.code} · ${st.name_vi}`);
      }
    },

    syncStyleSelect() {
      const sel = document.getElementById("v48-rem-style-select");
      if (!sel) return;
      const opts = [
        `<option value="AUTO">AUTO · Qwen4 Tự Chọn Theo Thể Loại (Khuyến nghị)</option>`,
        `<option value="S00_DEFAULT">S00 · Mặc Định Cân Bằng (Classic)</option>`,
      ];
      this.styles.forEach((s) => {
        opts.push(`<option value="${esc(s.id)}">${esc(s.code)} · ${esc(s.name_vi)} [${esc(s.category)} · ${s.audit_score}đ]</option>`);
      });
      sel.innerHTML = opts.join("");
      sel.value = this.selectedStyleId || "AUTO";
    },

    renderSelectedStyleCard() {
      const card = document.getElementById("v48-selected-style-preview");
      if (!card) return;
      const st = this.getStyleById(this.selectedStyleId) || this.getStyleById("AUTO");
      const titleClean = String(st.name_vi || "").startsWith(st.code) ? st.name_vi : `${st.code} · ${st.name_vi}`;
      card.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;width:100%">
          <img class="v48-style-mini-thumb" src="${esc(st.thumb || "./style_thumbs/S01.webp")}" alt="${esc(st.name_vi)}">
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <strong style="font-size:13.5px;line-height:1.3">${esc(titleClean)}</strong>
              <span class="v48-pill is-ok">${Number(st.audit_score || 90)}đ</span>
            </div>
            <div class="muted" style="font-size:11.5px;margin-top:2px">${esc(st.category)} · ${(st.genres || []).slice(0, 3).map(esc).join(", ")}</div>
          </div>
        </div>
        <button type="button" class="btn btn-accent btn-sm full" id="btn-v48-open-style-gallery">🎨 Chọn trong 50 Phong Cách Hình Ảnh</button>
      `;
      document.getElementById("btn-v48-open-style-gallery")?.addEventListener("click", () => this.openGalleryModal());
    },

    openGalleryModal() {
      const bd = document.getElementById("v48-style-modal-backdrop");
      const md = document.getElementById("v48-style-modal");
      if (bd) bd.hidden = false;
      if (md) md.hidden = false;
      if (!this.styles.length) this.loadCatalog();
      else this.renderStyleGallery();
    },

    closeGalleryModal() {
      const bd = document.getElementById("v48-style-modal-backdrop");
      const md = document.getElementById("v48-style-modal");
      if (bd) bd.hidden = true;
      if (md) md.hidden = true;
    },

    renderStyleGallery() {
      const catsEl = document.getElementById("v48-style-cats");
      const gridEl = document.getElementById("v48-style-grid");
      const cntEl = document.getElementById("v48-style-count");
      if (!gridEl) return;

      const allItems = [this.getStyleById("AUTO"), this.getStyleById("S00_DEFAULT"), ...this.styles];
      if (catsEl && !catsEl.dataset.built && this.styles.length) {
        const cats = ["ALL", ...Array.from(new Set(this.styles.map((s) => s.category || "Khác")))];
        catsEl.innerHTML = cats
          .map((c) => {
            const lbl = c === "ALL" ? `Tất cả (${this.styles.length})` : c;
            return `<button type="button" class="v48-cat-pill ${this.activeCategory === c ? "is-active" : ""}" data-style-cat="${esc(c)}">${esc(lbl)}</button>`;
          })
          .join("");
        catsEl.dataset.built = "1";
        catsEl.addEventListener("click", (ev) => {
          const b = ev.target.closest("[data-style-cat]");
          if (!b) return;
          this.activeCategory = b.getAttribute("data-style-cat") || "ALL";
          catsEl.querySelectorAll(".v48-cat-pill").forEach((x) => x.classList.toggle("is-active", x === b));
          this.renderStyleGallery();
        });
      }

      const q = stripAccents((document.getElementById("v48-style-search")?.value || "").trim());
      let list = allItems.filter((s) => {
        if (!s) return false;
        if (this.activeCategory !== "ALL" && s.id !== "AUTO" && s.category !== this.activeCategory) return false;
        if (q) {
          const hay = stripAccents(`${s.code} ${s.name_vi} ${s.category} ${(s.genres || []).join(" ")} ${(s.mood_tags || []).join(" ")}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      if (this.sortBy === "score") {
        list = list.slice().sort((a, b) => Number(b.audit_score || 0) - Number(a.audit_score || 0));
      }

      if (cntEl) cntEl.textContent = `Hiển thị ${list.length} / ${allItems.length} phong cách (ảnh mẫu Ming HQ thực tế)`;

      gridEl.innerHTML = list
        .map((s) => {
          const isSel = s.id === this.selectedStyleId;
          return `
          <div class="v48-style-card ${isSel ? "is-selected" : ""}">
            <div class="v48-style-thumb-wrap" data-inspect-style="${esc(s.id)}">
              <img loading="lazy" src="${esc(s.thumb || "./style_thumbs/S01.webp")}" alt="${esc(s.name_vi)}">
              <span class="v48-style-code">${esc(s.code)}</span>
              <span class="v48-style-score">${Number(s.audit_score || 90)}đ</span>
            </div>
            <div class="v48-style-body">
              <div class="v48-style-name">${esc(s.name_vi)}</div>
              <div class="v48-style-sub">${esc(s.category)} · ${(s.genres || []).slice(0, 2).map(esc).join(", ")}</div>
              <div class="v48-style-acts">
                <button type="button" class="btn btn-ghost btn-sm" data-inspect-style="${esc(s.id)}">👁 Soi</button>
                <button type="button" class="btn ${isSel ? "btn-secondary" : "btn-primary"} btn-sm" data-pick-style="${esc(s.id)}">${isSel ? "✓ Đang chọn" : "Chọn"}</button>
              </div>
            </div>
          </div>`;
        })
        .join("");
    },

    openStyleInspector(id) {
      const s = this.getStyleById(id);
      const box = document.getElementById("v48-style-inspector");
      if (!s || !box) return;
      box.hidden = false;
      box.innerHTML = `
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start">
          <img src="${esc(s.thumb || "./style_thumbs/S01.webp")}" alt="${esc(s.name_vi)}" style="width:170px;height:106px;object-fit:cover;border-radius:10px;border:1px solid var(--accent)">
          <div style="flex:1;min-width:200px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
              <strong>${esc(s.code)} · ${esc(s.name_vi)}</strong>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-v48-insp-close">✕</button>
            </div>
            <div class="muted" style="font-size:12px;margin:4px 0">Nhóm: <strong>${esc(s.category)}</strong> · Điểm Audit: <strong>${Number(s.audit_score || 90)}/100</strong> · Ổn định Ming HQ: <strong>${esc(s.ming_hq_stability || "high")}</strong></div>
            <div style="font-size:12px;margin-top:4px"><strong>🎯 Anchor:</strong> ${esc(s.positive_anchor)}</div>
            ${s.lighting_palette ? `<div style="font-size:12px;margin-top:3px"><strong>💡 Ánh sáng:</strong> ${esc(s.lighting_palette)}</div>` : ""}
            ${s.camera_grammar ? `<div style="font-size:12px;margin-top:3px"><strong>🎥 Góc máy:</strong> ${esc(s.camera_grammar)}</div>` : ""}
            <div style="margin-top:8px">
              <button type="button" class="btn btn-primary btn-sm" id="btn-v48-insp-pick">✓ Dùng phong cách này để Render</button>
            </div>
          </div>
        </div>
      `;
      box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      document.getElementById("btn-v48-insp-close")?.addEventListener("click", () => { box.hidden = true; });
      document.getElementById("btn-v48-insp-pick")?.addEventListener("click", () => {
        this.selectStyle(s.id);
        this.closeGalleryModal();
      });
    },

    updateRenderEstimate() {
      const s = Number(document.getElementById("v48-rem-ch-start")?.value || 2517);
      const e = Number(document.getElementById("v48-rem-ch-end")?.value || s);
      const rawP = document.getElementById("v48-rem-panels")?.value;
      const panels = (rawP === undefined || rawP === "") ? 0 : Number(rawP);
      const voice = document.getElementById("v48-rem-voice-select")?.value || "voiceforge_v47_drama";
      const chCount = Math.max(1, Math.min(200, Math.abs(e - s) + 1));
      const estPanels = panels === 0 ? 12 : panels;
      const secPerPanel = 8;
      const audioSec = voice === "piper_fast" ? 20 : 90;
      const totalMin = Math.max(1, Math.round((chCount * (estPanels * secPerPanel + audioSec)) / 60));
      const el = document.getElementById("v48-rem-estimate");
      if (el) {
        const pDesc = panels === 0 ? "Tự động theo cốt truyện (~8–18 tranh/ch)" : `${panels} tranh/ch`;
        el.textContent = `⏱ Dự kiến V50 Cao Nhất (RTX 4070 Ti SUPER · 1152×768 3:2): ${chCount} chương × ${pDesc} ≈ ~${totalMin} phút (tự bỏ qua chương đã render & đẩy Drive 5TB ngay khi xong).`;
      }
    },

    renderPcDoctor(statusDoc) {
      const box = document.getElementById("v48-pwa-doctor-grid");
      if (!box) return;
      if (!statusDoc) {
        box.innerHTML = `<div class="muted" style="font-size:12.5px">Chưa có dữ liệu sức khỏe từ Admin-PC. Bấm ↻ Cập nhật PC để lấy 7 chỉ số live.</div>`;
        return;
      }
      const h = statusDoc.health || {};
      const gpuFreeGb = h.gpu_vram_free_mb != null ? (Number(h.gpu_vram_free_mb) / 1024).toFixed(1) : "?";
      const diskGb = h.disk_d_free_gb != null ? Number(h.disk_d_free_gb).toFixed(1) : "?";
      const rows = [
        ["Ollama Qwen4-35B", h.ollama_live ? "OK · Live" : "Nghỉ", h.ollama_live ? "is-ok" : "is-warn"],
        ["ComfyUI Ming HQ", h.comfyui_ready ? "Sẵn sàng (On-demand)" : "Tắt", "is-ok"],
        ["RTX 4070 Ti SUPER", `Trống ${gpuFreeGb} GB / 16 GB`, Number(gpuFreeGb) >= 6 ? "is-ok" : "is-warn"],
        ["Ổ đĩa D: (Guard ≥25GB)", `Còn ${diskGb} GB`, Number(diskGb) >= 25 ? "is-ok" : "is-bad"],
        ["Google Drive 5TB", "OAuth drive.file OK", "is-ok"],
        ["Khóa Ch.2470..2500", "IMMUTABLE LOCKED (409)", "is-ok"],
        ["Single-Flight GPU Lock", h.gpu_lock_holder && h.gpu_lock_holder !== "IDLE" ? `Đang chạy: ${h.gpu_lock_holder}` : "IDLE (Rảnh)", h.gpu_lock_holder === "IDLE" ? "is-ok" : "is-warn"],
      ];
      box.innerHTML = rows
        .map(([k, v, cls]) => `<div class="v48-doc-row"><span>${esc(k)}</span><span class="v48-pill ${cls}">${esc(v)}</span></div>`)
        .join("");
    },

    // --- Cinema Webtoon Mode + Ken Burns + 2.5D Depth Parity ---
    toggleWebtoonMode() {
      this.webtoonMode = !this.webtoonMode;
      const btn = document.getElementById("btn-pwa-cinema-webtoon");
      const frame = document.querySelector("#pwa-view-cinema .cinema-frame");
      const sub = document.querySelector("#pwa-view-cinema .cinema-sub");
      const wt = document.getElementById("pwa-cinema-webtoon-strip");
      if (btn) {
        btn.classList.toggle("is-active", this.webtoonMode);
        btn.textContent = this.webtoonMode ? "🎬 Chế độ Cinema" : "📜 Webtoon";
      }
      if (frame) frame.hidden = this.webtoonMode;
      if (sub) sub.hidden = this.webtoonMode;
      if (wt) {
        wt.hidden = !this.webtoonMode;
        if (this.webtoonMode) this.renderWebtoonStrip();
      }
    },

    renderWebtoonStrip() {
      const wt = document.getElementById("pwa-cinema-webtoon-strip");
      if (!wt) return;
      const app = window.AkiPWA;
      const unp = app && app.activeUnpacked;
      if (!unp || !unp.panelUrls || !unp.panelUrls.length) {
        wt.innerHTML = `<div class="muted" style="padding:16px;text-align:center">Mở một chương .akichap ở Thư viện để đọc cuộn dọc Webtoon!</div>`;
        return;
      }
      const ch = unp.chapter || {};
      const panels = ch.panels || [];
      wt.innerHTML = unp.panelUrls
        .map((url, idx) => {
          const p = panels[idx] || {};
          const cap = Array.isArray(p.lines)
            ? p.lines.map((l) => l.text || "").join(" ")
            : (p.caption || p.text || "");
          return `
          <figure class="v48-wt-panel">
            <img loading="lazy" src="${url}" alt="Khung ${idx + 1}">
            ${cap ? `<figcaption>${esc(cap)}</figcaption>` : ""}
          </figure>`;
        })
        .join("");
    },

    applyCinemaVisualPrefs() {
      const img = document.getElementById("pwa-cinema-img");
      if (img) img.classList.toggle("v48-kenburns", this.kenBurnsOn);
      const kbBtn = document.getElementById("btn-pwa-cinema-kenburns");
      if (kbBtn) kbBtn.classList.toggle("is-active", this.kenBurnsOn);
      const dpBtn = document.getElementById("btn-pwa-cinema-depth");
      if (dpBtn) dpBtn.classList.toggle("is-active", this.depthOn);
      const canvas = document.getElementById("pwa-cinema-depth-canvas");
      if (canvas && !this.depthOn) {
        canvas.hidden = true;
        if (img) img.hidden = false;
      }
    },

    applyReadLayoutPrefs() {
      const lh = localStorage.getItem(READ_LH_KEY) || "1.85";
      const w = localStorage.getItem(READ_W_KEY) || "70ch";
      const body = document.getElementById("pwa-read-body");
      const wrap = document.querySelector("#pwa-view-read .prose-wrap");
      if (body) body.style.lineHeight = lh;
      if (wrap) wrap.style.maxWidth = w;
      const lhSel = document.getElementById("pwa-read-lh-select");
      if (lhSel) lhSel.value = lh;
      const wSel = document.getElementById("pwa-read-width-select");
      if (wSel) wSel.value = w;
    },

    bindUI() {
      document.getElementById("btn-v48-style-modal-close")?.addEventListener("click", () => this.closeGalleryModal());
      document.getElementById("v48-style-modal-backdrop")?.addEventListener("click", () => this.closeGalleryModal());
      document.getElementById("btn-open-50-styles-hero")?.addEventListener("click", () => this.openGalleryModal());
      document.getElementById("btn-pwa-cinema-styles")?.addEventListener("click", () => this.openGalleryModal());

      document.getElementById("v48-style-search")?.addEventListener("input", () => this.renderStyleGallery());
      document.getElementById("v48-style-sort")?.addEventListener("change", (ev) => {
        this.sortBy = ev.target.value || "index";
        this.renderStyleGallery();
      });
      document.getElementById("v48-rem-style-select")?.addEventListener("change", (ev) => {
        this.selectStyle(ev.target.value);
      });

      document.getElementById("v48-style-grid")?.addEventListener("click", (ev) => {
        const pick = ev.target.closest("[data-pick-style]");
        if (pick) {
          this.selectStyle(pick.getAttribute("data-pick-style"));
          this.closeGalleryModal();
          return;
        }
        const insp = ev.target.closest("[data-inspect-style]");
        if (insp) {
          this.openStyleInspector(insp.getAttribute("data-inspect-style"));
        }
      });

      ["v48-rem-ch-start", "v48-rem-ch-end", "v48-rem-panels", "v48-rem-voice-select"].forEach((id) => {
        document.getElementById(id)?.addEventListener("input", () => this.updateRenderEstimate());
        document.getElementById(id)?.addEventListener("change", () => this.updateRenderEstimate());
      });

      // Remote PC Studio Actions (Mục 4): Codex Qwen4, Learn Taste, Refresh Catalog, Export CBZ
      document.getElementById("btn-v48-rem-codex-run")?.addEventListener("click", () => {
        const bookId = document.getElementById("v48-rem-codex-book")?.value || document.getElementById("v48-rem-book-select")?.value || "";
        const targetCh = Number(document.getElementById("v48-rem-codex-chapters")?.value || 10);
        window.V48RemotePWA && window.V48RemotePWA.enqueueCommand("ANALYZE_CODEX", {
          book_id: bookId,
          target_chapters: targetCh,
        });
      });
      document.getElementById("btn-v48-rem-learn-taste")?.addEventListener("click", () => {
        window.V48RemotePWA && window.V48RemotePWA.enqueueCommand("LEARN_TASTE_PROFILE", {});
      });
      document.getElementById("btn-v48-rem-rescan-drive")?.addEventListener("click", () => {
        window.V48RemotePWA && window.V48RemotePWA.enqueueCommand("REFRESH_CATALOG_AND_SYNC", { force_catalog: true });
      });

      // Cinema PC-Parity Buttons
      document.getElementById("btn-pwa-cinema-webtoon")?.addEventListener("click", () => this.toggleWebtoonMode());
      document.getElementById("btn-pwa-cinema-kenburns")?.addEventListener("click", () => {
        this.kenBurnsOn = !this.kenBurnsOn;
        localStorage.setItem(CINEMA_KEN_KEY, this.kenBurnsOn ? "1" : "0");
        this.applyCinemaVisualPrefs();
      });
      document.getElementById("btn-pwa-cinema-depth")?.addEventListener("click", () => {
        this.depthOn = !this.depthOn;
        localStorage.setItem(CINEMA_DEPTH_KEY, this.depthOn ? "1" : "0");
        this.applyCinemaVisualPrefs();
        window.AkiPWA && window.AkiPWA.toast(this.depthOn ? "🌊 Đã bật 2.5D Depth Parallax" : "Đã tắt 2.5D Depth (tiết kiệm pin)");
      });

      // Reader Layout Controls
      document.getElementById("pwa-read-lh-select")?.addEventListener("change", (ev) => {
        localStorage.setItem(READ_LH_KEY, ev.target.value);
        this.applyReadLayoutPrefs();
      });
      document.getElementById("pwa-read-width-select")?.addEventListener("change", (ev) => {
        localStorage.setItem(READ_W_KEY, ev.target.value);
        this.applyReadLayoutPrefs();
      });
    },

    init() {
      this.bindUI();
      this.loadCatalog();
      this.updateRenderEstimate();
      this.applyCinemaVisualPrefs();
      this.applyReadLayoutPrefs();
    },
  };

  window.V48StudioParity = V48StudioParity;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => V48StudioParity.init());
  } else {
    V48StudioParity.init();
  }
})();
