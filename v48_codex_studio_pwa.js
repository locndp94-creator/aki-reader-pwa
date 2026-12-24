/* AKI Reader V48.2 — Cloud Web PWA AI Character Bible Studio, World/Plot Editor,
   50-Style Avatar Generator, Book Cast Sheet, Anti-Spoiler Story AI Q&A & Keyboard Shortcuts */
(() => {
  "use strict";

  const OVERRIDES_KEY = "aki_v482_codex_overrides";
  const CAST_KEY = "aki_v482_book_cast_overrides";

  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const WORLD_CATS = [
    ["all", "Tất cả"],
    ["power_system", "⚡ Hệ thống sức mạnh"],
    ["faction", "🏯 Thế lực / Tông môn"],
    ["location", "🗺 Địa danh"],
    ["artifact", "🗡 Bảo vật / Công pháp"],
    ["rules", "📜 Quy tắc thế giới"],
  ];

  function loadJsonLS(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return fallback;
  }

  function saveJsonLS(key, obj) {
    try {
      localStorage.setItem(key, JSON.stringify(obj));
    } catch (_) {}
  }

  function slugify(s) {
    return String(s || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 56) || ("item-" + Date.now());
  }

  const V48CodexStudio = {
    overrides: loadJsonLS(OVERRIDES_KEY, {}), // { [bookId]: { characters: {}, world: {}, arcs: {} } }
    castOverrides: loadJsonLS(CAST_KEY, {}),  // { [bookId]: { [charId]: voiceLabel } }
    activeWorldCat: "all",

    getBookId() {
      const app = window.AkiPWA;
      return (app && (app.getActiveBookId ? app.getActiveBookId() : app.activeBookId)) || "21b54b0dc81a8978c29454a4078bd8b8ee6a02b18776d68228f3736d121d8c68";
    },

    getBookOverrides(bid) {
      if (!this.overrides[bid]) this.overrides[bid] = { characters: {}, world: {}, arcs: {} };
      return this.overrides[bid];
    },

    applyLocalOverridesToBundle() {
      const app = window.AkiPWA;
      if (!app) return;
      const cx = app.codexBundle || app._codexData;
      if (!cx) return;
      const bid = this.getBookId();
      const ov = this.getBookOverrides(bid);

      // Apply character overrides/additions
      cx.characters = Array.isArray(cx.characters) ? cx.characters : [];
      Object.values(ov.characters || {}).forEach((patch) => {
        const idx = cx.characters.findIndex((x) => x.id === patch.id);
        if (idx >= 0) cx.characters[idx] = Object.assign({}, cx.characters[idx], patch);
        else cx.characters.unshift(patch);
      });

      // Apply world lore overrides/additions
      cx.world_lore = Array.isArray(cx.world_lore) ? cx.world_lore : [];
      Object.values(ov.world || {}).forEach((w) => {
        const idx = cx.world_lore.findIndex((x) => (x.id && x.id === w.id) || (x.title || x.name) === w.title);
        if (idx >= 0) cx.world_lore[idx] = Object.assign({}, cx.world_lore[idx], w);
        else cx.world_lore.unshift(w);
      });

      // Apply plot arc overrides/additions
      cx.story_arcs = Array.isArray(cx.story_arcs) ? cx.story_arcs : [];
      Object.values(ov.arcs || {}).forEach((a) => {
        const idx = cx.story_arcs.findIndex((x) => (x.id && x.id === a.id) || x.title === a.title);
        if (idx >= 0) cx.story_arcs[idx] = Object.assign({}, cx.story_arcs[idx], a);
        else cx.story_arcs.push(a);
      });
    },

    async saveCharacterPatch(patch, syncToPc) {
      const bid = this.getBookId();
      const cid = patch.id || slugify(patch.name);
      const clean = Object.assign({}, patch, {
        id: cid,
        book_id: bid,
        confidence: "user_verified",
        edited_at: new Date().toISOString(),
      });
      const ov = this.getBookOverrides(bid);
      ov.characters[cid] = clean;
      saveJsonLS(OVERRIDES_KEY, this.overrides);
      this.applyLocalOverridesToBundle();

      // Mirror into Sync V3 progressDoc so all 3 devices get it even if PC is off!
      const app = window.AkiPWA;
      if (app && app.progressDoc) {
        const b = app.progressDoc.books[bid] || { book_id: bid };
        b.character_overrides = Object.assign({}, b.character_overrides || {}, { [cid]: clean });
        b.updated_at = new Date().toISOString();
        app.progressDoc.books[bid] = b;
        app.saveLocalProgress && app.saveLocalProgress();
        app.syncProgress && app.syncProgress("codex_edit").catch(() => {});
        app.renderPwaCodex && app.renderPwaCodex();
      }

      if (syncToPc && window.V48RemotePWA && window.V48RemotePWA.getPinHash() && app && app.accessToken) {
        try {
          await window.V48RemotePWA.enqueueCommand("EDIT_CHARACTER_CODEX", clean);
        } catch (_) {}
      }
      app && app.toast(`✓ Đã lưu nhân vật "${clean.name}" (đồng bộ Web & PC)!`);
      return clean;
    },

    async saveWorldOrPlot(kind, item, syncToPc) {
      const bid = this.getBookId();
      const id = item.id || slugify(item.title || item.name);
      const clean = Object.assign({}, item, {
        id,
        book_id: bid,
        kind,
        confidence: "user_verified",
        edited_at: new Date().toISOString(),
      });
      const ov = this.getBookOverrides(bid);
      if (kind === "plot") ov.arcs[id] = clean;
      else ov.world[id] = clean;
      saveJsonLS(OVERRIDES_KEY, this.overrides);
      this.applyLocalOverridesToBundle();

      const app = window.AkiPWA;
      if (app) {
        app.renderPwaCodex && app.renderPwaCodex();
        this.renderEnhancedWorldAndArcs();
      }
      if (syncToPc && window.V48RemotePWA && window.V48RemotePWA.getPinHash() && app && app.accessToken) {
        try {
          await window.V48RemotePWA.enqueueCommand("EDIT_WORLD_OR_PLOT", clean);
        } catch (_) {}
      }
      app && app.toast(`✓ Đã lưu mục ${kind === "plot" ? "Cốt truyện" : "Thế giới"} "${clean.title}"!`);
      return clean;
    },

    buildStyleOptionsHtml(selectedId) {
      const styles = (window.V48StudioParity && window.V48StudioParity.styles) || [];
      const opts = [
        `<option value="AUTO" ${selectedId === "AUTO" ? "selected" : ""}>AUTO · Tự khớp thể loại truyện</option>`,
        `<option value="S00_DEFAULT" ${selectedId === "S00_DEFAULT" ? "selected" : ""}>S00 · Mặc Định Cân Bằng</option>`,
      ];
      styles.forEach((s) => {
        opts.push(`<option value="${esc(s.id)}" ${selectedId === s.id ? "selected" : ""}>${esc(s.code)} · ${esc(s.name_vi)} (${s.audit_score}đ)</option>`);
      });
      return opts.join("");
    },

    injectCharacterModalStudio(c) {
      const body = document.getElementById("pwa-modal-body");
      if (!body || !c) return;
      document.getElementById("v482-char-studio-wrap")?.remove();

      const bid = this.getBookId();
      const savedVoice = (this.castOverrides[bid] && this.castOverrides[bid][c.id]) || c.voice_preset || "";
      const defStyle = (window.V48StudioParity && window.V48StudioParity.selectedStyleId) || "AUTO";

      const wrap = document.createElement("div");
      wrap.id = "v482-char-studio-wrap";
      wrap.className = "v482-studio-wrap";
      wrap.innerHTML = `
        <!-- 1. 50-Style AI Avatar Studio (Remote Ming HQ on PC) -->
        <details class="v482-panel" open>
          <summary><strong>🎨 Tạo Avatar Nhân Vật Theo 50 Phong Cách (Ming HQ trên PC)</strong></summary>
          <div class="v482-form-grid">
            <label>Phong cách tranh (đủ 50 Style)
              <select id="v482-av-style" class="pwa-select">${this.buildStyleOptionsHtml(defStyle)}</select>
            </label>
            <label>Khung hình biến thể
              <select id="v482-av-variant" class="pwa-select">
                <option value="portrait" selected>Chân dung gần (Avatar 1:1)</option>
                <option value="combat">Chiến đấu (Combat)</option>
                <option value="fullbody">Toàn thân (Full-body)</option>
                <option value="realm">Cảnh giới / Thức tỉnh</option>
              </select>
            </label>
          </div>
          <input type="text" id="v482-av-prompt" class="pwa-input" style="width:100%;margin-top:6px" placeholder="Mô tả tạo hình (Việt hoặc Anh đều được, vd: áo trắng cầm kiếm băng, tóc bay)…">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px">
            <label style="font-size:12px;display:inline-flex;align-items:center;gap:5px"><input type="checkbox" id="v482-av-primary" checked> Đặt làm Avatar chính</label>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-v482-av-browse50">🎨 Xem 50 Style</button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-v482-av-generate">✨ Tạo Avatar trên PC</button>
            </div>
          </div>
          <div class="muted" id="v482-av-status" style="font-size:12px;margin-top:6px"></div>
        </details>

        <!-- 2. Edit Character Profile (2-Way Sync Web <-> PC) -->
        <details class="v482-panel">
          <summary><strong>✏️ Chỉnh Sửa Hồ Sơ Nhân Vật (Đồng bộ PC ↔ Web)</strong></summary>
          <div class="v482-form-grid" style="margin-top:8px">
            <label>Tên nhân vật <input type="text" id="v482-ed-name" class="pwa-input" value="${esc(c.name || "")}"></label>
            <label>Biệt hiệu (cách bằng dấu phẩy) <input type="text" id="v482-ed-aliases" class="pwa-input" value="${esc((c.aliases || []).join(", "))}"></label>
            <label>Giới tính
              <select id="v482-ed-gender" class="pwa-select">
                <option value="nam" ${c.gender !== "nu" ? "selected" : ""}>♂ Nam</option>
                <option value="nu" ${c.gender === "nu" ? "selected" : ""}>♀ Nữ</option>
              </select>
            </label>
            <label>Xuất hiện từ chương <input type="number" id="v482-ed-unlock" class="pwa-input" min="1" value="${Number(c.unlock_chapter || 1)}"></label>
            <label>Vai trò <input type="text" id="v482-ed-role" class="pwa-input" value="${esc(c.role || "")}"></label>
            <label>Phe phái <input type="text" id="v482-ed-faction" class="pwa-input" value="${esc(c.faction || "")}"></label>
            <label>Cảnh giới / Cấp bậc <input type="text" id="v482-ed-realm" class="pwa-input" value="${esc(c.realm || "")}"></label>
            <label>Giọng phân vai (Book Cast) <input type="text" id="v482-ed-voice" class="pwa-input" placeholder="vd: Voice Forge Nam Trầm #12" value="${esc(savedVoice)}"></label>
          </div>
          <label style="display:block;font-size:12px;margin-top:6px">Ngoại hình cố định (Immutable Traits — giữ mặt xuyên suốt các chương)
            <input type="text" id="v482-ed-imm" class="pwa-input" style="width:100%;margin-top:3px" value="${esc(c.immutable_traits || c.visual_look || "")}">
          </label>
          <label style="display:block;font-size:12px;margin-top:6px">Trang phục / Vũ khí giai đoạn này (Chapter Gear Delta)
            <input type="text" id="v482-ed-gear" class="pwa-input" style="width:100%;margin-top:3px" value="${esc(c.chapter_gear_delta || "")}">
          </label>
          <label style="display:block;font-size:12px;margin-top:6px">Tiểu sử tóm tắt (không spoiler)
            <textarea id="v482-ed-bio" class="pwa-input" rows="3" style="width:100%;margin-top:3px">${esc(c.bio || "")}</textarea>
          </label>
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm" id="btn-v482-ed-save">💾 Lưu &amp; Đồng bộ PC + Drive</button>
          </div>
        </details>
      `;
      body.appendChild(wrap);

      document.getElementById("btn-v482-av-browse50")?.addEventListener("click", () => {
        window.V48StudioParity && window.V48StudioParity.openGalleryModal();
      });

      document.getElementById("btn-v482-av-generate")?.addEventListener("click", async () => {
        const stEl = document.getElementById("v482-av-status");
        const styleId = document.getElementById("v482-av-style")?.value || "AUTO";
        const variant = document.getElementById("v482-av-variant")?.value || "portrait";
        const prompt = (document.getElementById("v482-av-prompt")?.value || "").trim();
        const setPrimary = Boolean(document.getElementById("v482-av-primary")?.checked);
        const desc = [c.immutable_traits, c.chapter_gear_delta, c.visual_look, c.role, c.bio].filter(Boolean).join(". ");
        if (!window.V48RemotePWA) return;
        const cmd = await window.V48RemotePWA.enqueueCommand("GENERATE_CHARACTER_AVATAR", {
          book_id: bid,
          char_id: c.id,
          char_name: c.name,
          char_gender: c.gender || "nam",
          char_desc: desc.slice(0, 320),
          style_id: styleId,
          variant_type: variant,
          custom_prompt: prompt,
          set_as_primary: setPrimary,
          set_as_main_avatar: setPrimary,
        });
        if (cmd && stEl) {
          stEl.textContent = `🚀 Đã gửi lệnh vẽ Avatar (${styleId} · ${variant}) sang Admin-PC Ming HQ! Khi xong sẽ tự đẩy vào Bách khoa qua Drive 5TB.`;
        }
      });

      document.getElementById("btn-v482-ed-save")?.addEventListener("click", async () => {
        const aliases = (document.getElementById("v482-ed-aliases")?.value || "").split(/[,;/]/).map((x) => x.trim()).filter(Boolean);
        const imm = (document.getElementById("v482-ed-imm")?.value || "").trim();
        const gear = (document.getElementById("v482-ed-gear")?.value || "").trim();
        const voice = (document.getElementById("v482-ed-voice")?.value || "").trim();
        if (voice) {
          this.castOverrides[bid] = Object.assign({}, this.castOverrides[bid] || {}, { [c.id]: voice });
          saveJsonLS(CAST_KEY, this.castOverrides);
        }
        await this.saveCharacterPatch({
          id: c.id,
          name: (document.getElementById("v482-ed-name")?.value || c.name).trim(),
          aliases,
          gender: document.getElementById("v482-ed-gender")?.value || "nam",
          unlock_chapter: Number(document.getElementById("v482-ed-unlock")?.value || 1),
          role: (document.getElementById("v482-ed-role")?.value || "").trim(),
          faction: (document.getElementById("v482-ed-faction")?.value || "").trim(),
          realm: (document.getElementById("v482-ed-realm")?.value || "").trim(),
          immutable_traits: imm,
          chapter_gear_delta: gear,
          visual_look: [imm, gear].filter(Boolean).join(". "),
          voice_preset: voice,
          bio: (document.getElementById("v482-ed-bio")?.value || "").trim(),
        }, true);
      });
    },

    renderEnhancedWorldAndArcs() {
      const app = window.AkiPWA;
      const cx = app && (app.codexBundle || app._codexData);
      const maxCh = Number(document.getElementById("pwa-codex-ch-input")?.value || 1);
      const allowSpoiler = Boolean(document.getElementById("pwa-codex-spoiler-optin")?.checked);

      const worldBox = document.getElementById("pwa-codex-world");
      if (worldBox && cx) {
        this.applyLocalOverridesToBundle();
        const allW = (cx.world_lore || []).filter((w) => allowSpoiler || Number(w.unlock_chapter || 1) <= maxCh);
        const filtered = this.activeWorldCat === "all" ? allW : allW.filter((w) => (w.category || "rules") === this.activeWorldCat);
        const pills = WORLD_CATS.map(([k, lbl]) =>
          `<button type="button" class="v48-cat-pill ${this.activeWorldCat === k ? "is-active" : ""}" data-v482-wcat="${k}">${lbl}</button>`
        ).join("");
        const cards = filtered.map((w) => `
          <div class="v482-lore-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
              <strong>${esc(w.title || w.name || "Mục Thế giới")}</strong>
              <span class="v48-pill is-ok">Ch.${Number(w.unlock_chapter || 1)} · ${esc(w.category || "rules")}</span>
            </div>
            <p style="margin:6px 0 0;font-size:13px;line-height:1.5">${esc(w.summary || w.description || "")}</p>
            ${w.evidence_quote ? `<div class="muted" style="font-size:11.5px;margin-top:5px">📖 "${esc(w.evidence_quote)}"</div>` : ""}
          </div>
        `).join("") || `<div class="muted" style="padding:10px 0">Chưa có mục Thế giới nào trong phạm vi ≤ Ch.${maxCh}. Bấm <strong>+ Thêm Thế giới</strong> hoặc <strong>🧠 Quét Qwen4</strong>!</div>`;

        let enh = document.getElementById("v482-world-enhanced");
        if (!enh) {
          enh = document.createElement("div");
          enh.id = "v482-world-enhanced";
          enh.style.marginBottom = "12px";
          worldBox.prepend(enh);
        }
        enh.innerHTML = `
          <div class="v48-style-cats" id="v482-wcat-bar">${pills}</div>
          <div class="v482-lore-list">${cards}</div>
        `;
        enh.querySelector("#v482-wcat-bar")?.addEventListener("click", (ev) => {
          const b = ev.target.closest("[data-v482-wcat]");
          if (!b) return;
          this.activeWorldCat = b.getAttribute("data-v482-wcat") || "all";
          this.renderEnhancedWorldAndArcs();
        });
      }

      const arcsBox = document.getElementById("pwa-codex-arcs");
      if (arcsBox && cx) {
        const allA = (cx.story_arcs || []).filter((a) => allowSpoiler || Number(a.start_chapter || 1) <= maxCh);
        let enhA = document.getElementById("v482-arcs-enhanced");
        if (!enhA) {
          enhA = document.createElement("div");
          enhA.id = "v482-arcs-enhanced";
          enhA.style.marginBottom = "12px";
          arcsBox.prepend(enhA);
        }
        const customArcs = allA.filter((a) => a.turning_points?.length || a.active_conflicts?.length || a.foreshadowing?.length || a.confidence === "user_verified");
        enhA.innerHTML = customArcs.map((a) => `
          <div class="v482-lore-card" style="border-left:3px solid var(--accent)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
              <strong>🗺 ${esc(a.title)}</strong>
              <span class="v48-pill is-ok">Ch.${Number(a.start_chapter || 1)}–${Number(a.end_chapter || a.start_chapter || 1)}</span>
            </div>
            <p style="margin:6px 0 0;font-size:13px;line-height:1.5">${esc(a.summary_30s || a.summary_vi || "")}</p>
            ${a.turning_points?.length ? `<div style="font-size:12px;margin-top:6px"><strong>⚡ Bước ngoặt:</strong> ${a.turning_points.map(esc).join(" · ")}</div>` : ""}
            ${a.active_conflicts?.length ? `<div style="font-size:12px;margin-top:4px"><strong>⚔ Xung đột chính:</strong> ${a.active_conflicts.map(esc).join(" · ")}</div>` : ""}
            ${a.foreshadowing?.length ? `<div style="font-size:12px;margin-top:4px"><strong>🔮 Phục bút:</strong> ${a.foreshadowing.map(esc).join(" · ")}</div>` : ""}
          </div>
        `).join("");
      }
    },

    openQuickModal(title, html, onBind) {
      const bd = document.getElementById("v482-quick-backdrop");
      const md = document.getElementById("v482-quick-modal");
      const tt = document.getElementById("v482-quick-title");
      const bdEl = document.getElementById("v482-quick-body");
      if (!bd || !md || !bdEl) return;
      if (tt) tt.textContent = title;
      bdEl.innerHTML = html;
      bd.hidden = false;
      md.hidden = false;
      if (typeof onBind === "function") onBind(bdEl);
    },

    closeQuickModal() {
      const bd = document.getElementById("v482-quick-backdrop");
      const md = document.getElementById("v482-quick-modal");
      if (bd) bd.hidden = true;
      if (md) md.hidden = true;
    },

    openAddCharacterModal() {
      const maxCh = Number(document.getElementById("pwa-codex-ch-input")?.value || 1);
      this.openQuickModal("➕ Thêm Nhân Vật Mới (Bách Khoa PC ↔ Web)", `
        <div class="v482-form-grid">
          <label>Tên nhân vật * <input type="text" id="v482-nc-name" class="pwa-input" placeholder="vd: Khương Vọng"></label>
          <label>Biệt hiệu <input type="text" id="v482-nc-aliases" class="pwa-input" placeholder="Trấn Hà Chân Quân…"></label>
          <label>Giới tính
            <select id="v482-nc-gender" class="pwa-select"><option value="nam">♂ Nam</option><option value="nu">♀ Nữ</option></select>
          </label>
          <label>Từ chương <input type="number" id="v482-nc-unlock" class="pwa-input" min="1" value="${maxCh}"></label>
          <label>Vai trò <input type="text" id="v482-nc-role" class="pwa-input" placeholder="Nhân vật chính / Sư phụ…"></label>
          <label>Phe phái <input type="text" id="v482-nc-faction" class="pwa-input" placeholder="Tông môn / Tổ chức…"></label>
          <label>Cảnh giới <input type="text" id="v482-nc-realm" class="pwa-input" placeholder="Cảnh giới tại mốc chương…"></label>
        </div>
        <label style="display:block;font-size:12px;margin-top:6px">Ngoại hình cố định (dùng vẽ Avatar AI)
          <input type="text" id="v482-nc-imm" class="pwa-input" style="width:100%;margin-top:3px" placeholder="vd: thiếu niên áo xanh, ánh mắt sắc, đeo kiếm cổ…">
        </label>
        <label style="display:block;font-size:12px;margin-top:6px">Tiểu sử tóm tắt (0% spoiler)
          <textarea id="v482-nc-bio" class="pwa-input" rows="3" style="width:100%;margin-top:3px"></textarea>
        </label>
        <div class="hero-btns" style="margin-top:10px">
          <button type="button" class="btn btn-primary" id="btn-v482-nc-save">✓ Lưu Nhân Vật (Web + PC)</button>
        </div>
      `, (root) => {
        root.querySelector("#btn-v482-nc-save")?.addEventListener("click", async () => {
          const name = (root.querySelector("#v482-nc-name")?.value || "").trim();
          if (!name) { window.AkiPWA && window.AkiPWA.toast("Hãy nhập tên nhân vật."); return; }
          const aliases = (root.querySelector("#v482-nc-aliases")?.value || "").split(/[,;/]/).map((x) => x.trim()).filter(Boolean);
          const imm = (root.querySelector("#v482-nc-imm")?.value || "").trim();
          await this.saveCharacterPatch({
            name, aliases,
            gender: root.querySelector("#v482-nc-gender")?.value || "nam",
            unlock_chapter: Number(root.querySelector("#v482-nc-unlock")?.value || 1),
            role: (root.querySelector("#v482-nc-role")?.value || "").trim(),
            faction: (root.querySelector("#v482-nc-faction")?.value || "").trim(),
            realm: (root.querySelector("#v482-nc-realm")?.value || "").trim(),
            immutable_traits: imm,
            visual_look: imm,
            bio: (root.querySelector("#v482-nc-bio")?.value || "").trim(),
          }, true);
          this.closeQuickModal();
        });
      });
    },

    openAddWorldModal() {
      const maxCh = Number(document.getElementById("pwa-codex-ch-input")?.value || 1);
      this.openQuickModal("🌏 Thêm / Sửa Mục Thế Giới (World Lore)", `
        <div class="v482-form-grid">
          <label>Tên khái niệm / Địa danh / Thế lực * <input type="text" id="v482-nw-title" class="pwa-input" placeholder="vd: Thần Lâm Cảnh / Lăng Tiêu Các"></label>
          <label>Phân loại 5 trụ cột
            <select id="v482-nw-cat" class="pwa-select">
              <option value="power_system">⚡ Hệ thống sức mạnh</option>
              <option value="faction">🏯 Thế lực / Tông môn</option>
              <option value="location">🗺 Địa danh</option>
              <option value="artifact">🗡 Bảo vật / Công pháp</option>
              <option value="rules">📜 Quy tắc thế giới</option>
            </select>
          </label>
          <label>Mốc chương mở khóa <input type="number" id="v482-nw-ch" class="pwa-input" min="1" value="${maxCh}"></label>
        </div>
        <label style="display:block;font-size:12px;margin-top:6px">Mô tả chi tiết (0% spoiler)
          <textarea id="v482-nw-sum" class="pwa-input" rows="3" style="width:100%;margin-top:3px"></textarea>
        </label>
        <label style="display:block;font-size:12px;margin-top:6px">Trích dẫn nguyên tác (tùy chọn)
          <input type="text" id="v482-nw-quote" class="pwa-input" style="width:100%;margin-top:3px">
        </label>
        <div class="hero-btns" style="margin-top:10px">
          <button type="button" class="btn btn-primary" id="btn-v482-nw-save">✓ Lưu Thế Giới (Web + PC)</button>
        </div>
      `, (root) => {
        root.querySelector("#btn-v482-nw-save")?.addEventListener("click", async () => {
          const title = (root.querySelector("#v482-nw-title")?.value || "").trim();
          if (!title) { window.AkiPWA && window.AkiPWA.toast("Hãy nhập tên mục Thế giới."); return; }
          await this.saveWorldOrPlot("world", {
            title, name: title,
            category: root.querySelector("#v482-nw-cat")?.value || "rules",
            unlock_chapter: Number(root.querySelector("#v482-nw-ch")?.value || 1),
            summary: (root.querySelector("#v482-nw-sum")?.value || "").trim(),
            evidence_quote: (root.querySelector("#v482-nw-quote")?.value || "").trim(),
          }, true);
          this.closeQuickModal();
        });
      });
    },

    openAddPlotModal() {
      const maxCh = Number(document.getElementById("pwa-codex-ch-input")?.value || 1);
      this.openQuickModal("🗺 Thêm / Sửa Chặng Cốt Truyện (Plot Arc)", `
        <div class="v482-form-grid">
          <label>Tên chặng / Quyển * <input type="text" id="v482-np-title" class="pwa-input" placeholder="vd: Quyển 1 · Minh Nguyệt Tại Thiên"></label>
          <label>Từ chương <input type="number" id="v482-np-st" class="pwa-input" min="1" value="${Math.max(1, maxCh - 10)}"></label>
          <label>Đến chương <input type="number" id="v482-np-en" class="pwa-input" min="1" value="${maxCh}"></label>
        </div>
        <label style="display:block;font-size:12px;margin-top:6px">Tóm tắt cốt truyện 30s (0% spoiler)
          <textarea id="v482-np-sum" class="pwa-input" rows="3" style="width:100%;margin-top:3px"></textarea>
        </label>
        <label style="display:block;font-size:12px;margin-top:6px">Bước ngoặt chính (mỗi dòng 1 ý)
          <textarea id="v482-np-tp" class="pwa-input" rows="2" style="width:100%;margin-top:3px"></textarea>
        </label>
        <label style="display:block;font-size:12px;margin-top:6px">Xung đột chính / Phục bút (mỗi dòng 1 ý)
          <textarea id="v482-np-cf" class="pwa-input" rows="2" style="width:100%;margin-top:3px"></textarea>
        </label>
        <div class="hero-btns" style="margin-top:10px">
          <button type="button" class="btn btn-primary" id="btn-v482-np-save">✓ Lưu Cốt Truyện (Web + PC)</button>
        </div>
      `, (root) => {
        root.querySelector("#btn-v482-np-save")?.addEventListener("click", async () => {
          const title = (root.querySelector("#v482-np-title")?.value || "").trim();
          if (!title) { window.AkiPWA && window.AkiPWA.toast("Hãy nhập tên chặng cốt truyện."); return; }
          await this.saveWorldOrPlot("plot", {
            title,
            start_chapter: Number(root.querySelector("#v482-np-st")?.value || 1),
            end_chapter: Number(root.querySelector("#v482-np-en")?.value || 1),
            summary_30s: (root.querySelector("#v482-np-sum")?.value || "").trim(),
            turning_points: (root.querySelector("#v482-np-tp")?.value || "").split("\n").map((x) => x.trim()).filter(Boolean),
            active_conflicts: (root.querySelector("#v482-np-cf")?.value || "").split("\n").map((x) => x.trim()).filter(Boolean),
          }, true);
          this.closeQuickModal();
        });
      });
    },

    openAskStoryAIModal() {
      const app = window.AkiPWA;
      const maxCh = Number(app?.activeReadChapterNum || document.getElementById("pwa-codex-ch-input")?.value || 1);
      this.openQuickModal(`🤖 Hỏi AI Chống Spoiler (≤ Ch.${maxCh} · Qwen4-35B PC)`, `
        <p class="muted" style="font-size:12.5px;margin-bottom:8px">Câu hỏi được gửi qua Google Drive 5TB tới Qwen4-35B trên Admin-PC, khóa nghiêm ngặt <strong>≤ Ch.${maxCh} (0% spoiler)</strong>.</p>
        <textarea id="v482-ai-q" class="pwa-input" rows="3" style="width:100%" placeholder="Vd: Khương Vọng và Trọng Huyền Thắng quen nhau thế nào? Hệ thống cảnh giới gồm mấy bậc?"></textarea>
        <div class="hero-btns" style="margin-top:8px">
          <button type="button" class="btn btn-primary" id="btn-v482-ai-send">🚀 Hỏi Qwen4-35B (0% Spoiler)</button>
        </div>
        <div id="v482-ai-out" class="v482-lore-card" style="margin-top:10px" hidden></div>
      `, (root) => {
        root.querySelector("#btn-v482-ai-send")?.addEventListener("click", async () => {
          const q = (root.querySelector("#v482-ai-q")?.value || "").trim();
          const out = root.querySelector("#v482-ai-out");
          if (!q || !window.V48RemotePWA) return;
          const cmd = await window.V48RemotePWA.enqueueCommand("ASK_STORY_AI", {
            book_id: this.getBookId(),
            question: q,
            max_chapter: maxCh,
          });
          if (cmd && out) {
            out.hidden = false;
            out.innerHTML = `<div class="muted">⏳ Đã gửi câu hỏi lên Admin-PC (Qwen4-35B ≤ Ch.${maxCh})… đang chờ trả lời (~10–25s)…</div>`;
            const cmdId = cmd.cmd_id;
            let tries = 0;
            const iv = setInterval(async () => {
              tries++;
              await window.V48RemotePWA.refreshAll(false);
              const qCmds = (window.V48RemotePWA.queueDoc && window.V48RemotePWA.queueDoc.commands) || [];
              const hit = qCmds.find((x) => x.cmd_id === cmdId);
              if (hit && hit.status === "completed" && hit.result) {
                clearInterval(iv);
                const cits = Array.isArray(hit.result.citations) ? hit.result.citations : [];
                const citHtml = cits.length
                  ? `<div style="margin-top:8px;padding-top:6px;border-top:1px solid var(--border);font-size:12px"><strong>📖 Dẫn chứng ≤ Ch.${maxCh}:</strong>${cits.map((ct) => `<div class="muted">• [Ch.${Number(ct.chapter || 1)}] ${esc(ct.source || "")}: ${esc(ct.quote || "")}</div>`).join("")}</div>`
                  : "";
                out.innerHTML = `<strong>🤖 Qwen4-35B (0% Spoiler ≤ Ch.${maxCh}):</strong><p style="margin:6px 0 0;white-space:pre-wrap;line-height:1.55">${esc(hit.result.answer || "")}</p>${citHtml}`;
              } else if (hit && hit.status === "failed") {
                clearInterval(iv);
                out.innerHTML = `<span class="v48-pill is-bad">Lỗi: ${esc(hit.error || "")}</span>`;
              } else if (tries >= 18) {
                clearInterval(iv);
              }
            }, 5000);
          }
        });
      });
    },

    openShortcutsModal() {
      this.openQuickModal("⌨️ Phím Tắt Nhanh (PC & Bàn Phím Tablet)", `
        <div class="v48-doc-grid">
          <div class="v48-doc-row"><span>Phát / Tạm dừng Audio</span><span class="v48-pill is-ok">Space</span></div>
          <div class="v48-doc-row"><span>Khung tranh Trước / Sau</span><span class="v48-pill is-ok">← / →</span></div>
          <div class="v48-doc-row"><span>Đổi nền Sáng / Sepia / OLED / Hổ Phách</span><span class="v48-pill is-ok">T</span></div>
          <div class="v48-doc-row"><span>Mở Kho 50 Phong Cách</span><span class="v48-pill is-ok">S</span></div>
          <div class="v48-doc-row"><span>Chế độ Cinema ↔ Webtoon</span><span class="v48-pill is-ok">W</span></div>
          <div class="v48-doc-row"><span>Mở Bảng Phím Tắt</span><span class="v48-pill is-ok">?</span></div>
        </div>
      `);
    },

    patchAppHooks() {
      const app = window.AkiPWA;
      if (!app || app._v482Hooked) return;
      app._v482Hooked = true;
      const origOpenChar = app.openPwaCharacterModal && app.openPwaCharacterModal.bind(app);
      if (origOpenChar) {
        app.openPwaCharacterModal = (c, visChars, allRels, maxCh) => {
          this.applyLocalOverridesToBundle();
          const bid = this.getBookId();
          const ovChar = (this.getBookOverrides(bid).characters || {})[c.id];
          const merged = ovChar ? Object.assign({}, c, ovChar) : c;
          origOpenChar(merged, visChars, allRels, maxCh);
          this.injectCharacterModalStudio(merged);
        };
      }
      const origRenderCodex = app.renderPwaCodex && app.renderPwaCodex.bind(app);
      if (origRenderCodex) {
        app.renderPwaCodex = (...a) => {
          this.applyLocalOverridesToBundle();
          const r = origRenderCodex(...a);
          this.renderEnhancedWorldAndArcs();
          return r;
        };
      }
    },

    bindUI() {
      document.getElementById("btn-v482-quick-close")?.addEventListener("click", () => this.closeQuickModal());
      document.getElementById("v482-quick-backdrop")?.addEventListener("click", () => this.closeQuickModal());
      document.getElementById("btn-v482-add-char")?.addEventListener("click", () => this.openAddCharacterModal());
      document.getElementById("btn-v482-add-world")?.addEventListener("click", () => this.openAddWorldModal());
      document.getElementById("btn-v482-add-plot")?.addEventListener("click", () => this.openAddPlotModal());
      document.getElementById("btn-v482-ask-ai")?.addEventListener("click", () => this.openAskStoryAIModal());
      document.getElementById("btn-pwa-read-ask-ai")?.addEventListener("click", () => this.openAskStoryAIModal());
      document.getElementById("btn-v482-codex-scan-qwen4")?.addEventListener("click", () => {
        window.V48RemotePWA && window.V48RemotePWA.enqueueCommand("ANALYZE_CODEX", {
          book_id: this.getBookId(),
          target_chapters: 30,
        });
      });
      document.getElementById("btn-pwa-shortcuts")?.addEventListener("click", () => this.openShortcutsModal());

      // Keyboard shortcuts (ignored when typing inside input/textarea/select)
      document.addEventListener("keydown", (ev) => {
        const tag = (ev.target && ev.target.tagName) || "";
        if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
        if (ev.key === "?") { this.openShortcutsModal(); }
        else if (ev.key === "s" || ev.key === "S") { window.V48StudioParity && window.V48StudioParity.openGalleryModal(); }
        else if (ev.key === "w" || ev.key === "W") {
          const cv = document.getElementById("pwa-view-cinema");
          if (cv && !cv.hidden) window.V48StudioParity && window.V48StudioParity.toggleWebtoonMode();
        } else if (ev.key === "t" || ev.key === "T") {
          document.getElementById("btn-pwa-theme")?.click();
        }
      });
    },

    init() {
      this.bindUI();
      this.patchAppHooks();
      setTimeout(() => {
        this.patchAppHooks();
        this.applyLocalOverridesToBundle();
        this.renderEnhancedWorldAndArcs();
      }, 900);
    },
  };

  window.V48CodexStudio = V48CodexStudio;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => V48CodexStudio.init());
  } else {
    V48CodexStudio.init();
  }
})();
