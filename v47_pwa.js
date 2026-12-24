(() => {
  "use strict";

  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function ensurePwaV47CodexPanel() {
    const codexView = document.querySelector("#pwa-view-codex .container") || document.getElementById("pwa-view-codex");
    if (!codexView || document.getElementById("pwa-v47-graph-card")) return;
    const card = document.createElement("div");
    card.id = "pwa-v47-graph-card";
    card.className = "pwa-card";
    card.style.marginTop = "12px";
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <strong style="font-size:14px">🌐 Temporal Graph &amp; Semantic Arcs (V47 · 0% Spoiler)</strong>
        <span id="pwa-v47-graph-badge" style="font-size:11px;padding:3px 8px;border-radius:999px;background:rgba(16,185,129,.16);color:#34d399;font-weight:600">✓ Grounded</span>
      </div>
      <div id="pwa-v47-graph-meta" class="muted" style="font-size:12px;margin-bottom:8px"></div>
      <div id="pwa-v47-graph-svg" style="background:rgba(0,0,0,0.28);border:1px solid var(--border);border-radius:10px;padding:6px;overflow:hidden;margin-bottom:10px"></div>
      <div id="pwa-v47-arcs-list" style="display:flex;flex-direction:column;gap:8px"></div>
    `;
    codexView.appendChild(card);
  }

  function renderPwaTemporalGraph(codex, maxCh) {
    ensurePwaV47CodexPanel();
    const metaEl = document.getElementById("pwa-v47-graph-meta");
    const svgEl = document.getElementById("pwa-v47-graph-svg");
    const arcsEl = document.getElementById("pwa-v47-arcs-list");
    if (!metaEl || !svgEl || !arcsEl || !codex) return;

    const sg = codex.story_graph || {};
    let nodes = Array.isArray(sg.nodes) ? sg.nodes : [];
    let edges = Array.isArray(sg.edges) ? sg.edges : [];
    let arcs = Array.isArray(sg.semantic_arcs) && sg.semantic_arcs.length
      ? sg.semantic_arcs
      : (Array.isArray(codex.semantic_arcs) ? codex.semantic_arcs : (codex.story_arcs || []));

    if (maxCh > 0) {
      edges = edges.filter((e) => Number(e.valid_from_ch || 1) <= maxCh && Number(e.source_ch || e.valid_from_ch || 1) <= maxCh);
      const visIds = new Set();
      edges.forEach((e) => { visIds.add(e.source); visIds.add(e.target); });
      if (visIds.size) nodes = nodes.filter((n) => visIds.has(n.id));
      arcs = arcs.filter((a) => Number(a.start_chapter || 1) <= maxCh);
    }

    // Fallback from characters + relationships if codex_bundle has no prebuilt story_graph
    if (!edges.length && Array.isArray(codex.relationships)) {
      const cmap = {};
      (codex.characters || []).forEach((c) => { cmap[c.id] = c.name; });
      edges = codex.relationships
        .filter((r) => Number(r.unlock_chapter || 1) <= maxCh && Number(r.source_chapter || r.unlock_chapter || 1) <= maxCh)
        .slice(0, 12)
        .map((r) => ({
          source: r.source, source_label: cmap[r.source] || r.source,
          target: r.target, target_label: cmap[r.target] || r.target,
          predicate: r.label || r.type || "quan hệ",
          valid_from_ch: r.unlock_chapter || 1,
          source_ch: r.source_chapter || r.unlock_chapter || 1,
        }));
      const seen = new Set();
      nodes = [];
      edges.forEach((e) => {
        if (!seen.has(e.source)) { seen.add(e.source); nodes.push({ id: e.source, label: e.source_label }); }
        if (!seen.has(e.target)) { seen.add(e.target); nodes.push({ id: e.target, label: e.target_label }); }
      });
    }

    metaEl.textContent = `Khóa chống spoiler ≤ Ch.${maxCh} · ${nodes.length} thực thể · ${edges.length} cạnh thời gian · ${arcs.length} Chặng ngữ nghĩa.`;

    const byId = {};
    nodes.forEach((n) => { byId[n.id] = n; });
    const pairEdge = {};
    edges.forEach((e) => {
      if (!e.source || !e.target || e.source === e.target) return;
      const k = e.source < e.target ? `${e.source}|${e.target}` : `${e.target}|${e.source}`;
      pairEdge[k] = e;
    });
    const dedupEdges = Object.values(pairEdge);
    const center = nodes[0];
    const showN = center ? [center] : [];
    const seenN = new Set(showN.map((n) => n.id));
    if (center) {
      dedupEdges.forEach((e) => {
        if (showN.length >= 6) return;
        const other = e.source === center.id ? e.target : (e.target === center.id ? e.source : "");
        if (other && !seenN.has(other) && byId[other]) { seenN.add(other); showN.push(byId[other]); }
      });
    }
    nodes.forEach((n) => { if (showN.length < 6 && !seenN.has(n.id)) { seenN.add(n.id); showN.push(n); } });
    const showE = dedupEdges.filter((e) => seenN.has(e.source) && seenN.has(e.target)).slice(0, 8);
    const W = 340, H = 240, cx = W / 2, cy = H / 2;
    const pos = {};
    if (showN.length) {
      pos[showN[0].id] = { x: cx, y: cy };
      const ring = showN.slice(1);
      ring.forEach((n, i) => {
        const ang = (i / Math.max(1, ring.length)) * Math.PI * 2 - Math.PI / 2;
        pos[n.id] = { x: cx + Math.cos(ang) * 114, y: cy + Math.sin(ang) * 82 };
      });
    }
    const eSvg = showE.map((e) => {
      const a = pos[e.source], b = pos[e.target];
      if (!a || !b) return "";
      const mx = a.x + (b.x - a.x) * 0.56, my = a.y + (b.y - a.y) * 0.56;
      const lbl = `${(e.predicate || "").slice(0, 12)} (Ch.${e.valid_from_ch || 1})`;
      return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(212,166,86,0.58)" stroke-width="1.4"/>
        <rect x="${(mx - 48).toFixed(1)}" y="${(my - 8).toFixed(1)}" width="96" height="15" rx="5" fill="rgba(12,16,23,0.92)" stroke="rgba(212,166,86,0.35)" stroke-width="0.7"/>
        <text x="${mx.toFixed(1)}" y="${(my + 2.5).toFixed(1)}" fill="#fbbf24" font-size="8" text-anchor="middle">${esc(lbl)}</text>`;
    }).join("");
    const nSvg = showN.map((n, i) => {
      const p = pos[n.id];
      const r = i === 0 ? 18 : 13;
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${i === 0 ? "#d4a656" : "#1e293b"}" stroke="#fbbf24" stroke-width="1.4"/>
        <text x="${p.x.toFixed(1)}" y="${(p.y + r + 12).toFixed(1)}" fill="#f1f5f9" font-size="9.5" font-weight="600" text-anchor="middle">${esc((n.label || n.id).slice(0, 15))}</text>`;
    }).join("");
    svgEl.innerHTML = showN.length
      ? `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">${eSvg}${nSvg}</svg>`
      : `<div class="muted" style="font-size:12px;padding:8px">Kéo thanh mốc chương để xem đồ thị quan hệ theo thời gian.</div>`;

    arcsEl.innerHTML = arcs.slice(0, 5).map((a) => `
      <div style="padding:9px 10px;border:1px solid var(--border);border-left:3px solid var(--accent);border-radius:8px;background:rgba(255,255,255,0.02)">
        <div style="font-weight:700;font-size:12.5px">${esc(a.title)}</div>
        <div class="muted" style="font-size:11px;margin:2px 0">Ch.${a.start_chapter} – Ch.${a.end_chapter}</div>
        <div style="font-size:12px;line-height:1.4;opacity:.9">${esc((a.summary_vi || a.summary_30s || "").slice(0, 150))}</div>
      </div>
    `).join("") || `<div class="muted" style="font-size:12px">Chưa có Chặng ngữ nghĩa trong phạm vi ≤ Ch.${maxCh}.</div>`;
  }

  function refreshFromApp() {
    const app = window.AkiPWA;
    if (!app) return;
    const cx = app.codexBundle || app._codexData;
    const ch = Number(document.getElementById("pwa-codex-ch-input")?.value || app.activeReadChapterNum || 10);
    if (cx) renderPwaTemporalGraph(cx, ch);
  }

  function init() {
    ensurePwaV47CodexPanel();
    document.querySelectorAll('[data-tab="codex"]').forEach((b) => b.addEventListener("click", () => setTimeout(refreshFromApp, 300)));
    document.getElementById("pwa-codex-ch-input")?.addEventListener("change", () => setTimeout(refreshFromApp, 150));
    document.getElementById("pwa-codex-ch-range")?.addEventListener("input", () => setTimeout(refreshFromApp, 150));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.V47PWA = {
    renderPwaTemporalGraph,
    refreshFromApp,
  };
})();
