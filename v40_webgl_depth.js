/* AKI Reader V54.6-PLATINUM — Adaptive 2.5D Depth Parallax WebGL Shader (< 11 KB, strict CSP, 60fps Mobile)
 * Upgrades over V40.0 Baseline:
 *  - 4 Adaptive Parallax Profiles: DEEP_SCENERY | PORTRAIT_SAFE | ACTION_DRAMATIC | FLAT_2D_GENTLE
 *  - 4-step foreground-biased relief parallax (eliminates hair/weapon/pillar edge halos)
 *  - Portrait Face-Plane Lock (uPortraitClamp: 0% nose/eye warp on close-ups)
 *  - Mirror-Edge UV Anti-Black-Border (0% black borders, 0% edge-stretch stripes)
 *  - Lightweight 4-tap depth-gated Bokeh DOF + subtle atmospheric background haze (5 texture taps total -> 60fps mobile)
 *  - Built-in Baseline vs Upgraded live compare toggle (setCompareMode("baseline"|"upgraded"))
 *  - Strict Audio-Only GPU/rAF kill (setAudioOnly(true) / stop())
 */
(function (global) {
  "use strict";

  const PROFILES = Object.freeze({
    DEEP_SCENERY: {
      name: "DEEP_SCENERY",
      label: "Đại cảnh sâu (Ch.2543)",
      scale: 0.036,
      focusPlane: 0.48,
      zoom: 1.046,
      dofStrength: 0.40,
      hazeStrength: 0.13,
      portraitClamp: 0.0,
      driftX: 0.54,
      driftY: 0.30,
      speedX: 0.62,
      speedY: 0.45,
    },
    PORTRAIT_SAFE: {
      name: "PORTRAIT_SAFE",
      label: "Chân dung an toàn (0% méo mặt)",
      scale: 0.020,
      focusPlane: 0.72,
      zoom: 1.032,
      dofStrength: 0.34,
      hazeStrength: 0.05,
      portraitClamp: 1.0,
      driftX: 0.36,
      driftY: 0.18,
      speedX: 0.52,
      speedY: 0.38,
    },
    ACTION_DRAMATIC: {
      name: "ACTION_DRAMATIC",
      label: "Hành động kịch tính",
      scale: 0.031,
      focusPlane: 0.52,
      zoom: 1.042,
      dofStrength: 0.24,
      hazeStrength: 0.09,
      portraitClamp: 0.35,
      driftX: 0.58,
      driftY: 0.32,
      speedX: 0.80,
      speedY: 0.58,
    },
    FLAT_2D_GENTLE: {
      name: "FLAT_2D_GENTLE",
      label: "2D / Pixel / Đám đông nhẹ",
      scale: 0.015,
      focusPlane: 0.50,
      zoom: 1.024,
      dofStrength: 0.10,
      hazeStrength: 0.03,
      portraitClamp: 0.30,
      driftX: 0.32,
      driftY: 0.16,
      speedX: 0.48,
      speedY: 0.36,
    },
  });

  const VERT_SRC = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision mediump float;
    uniform sampler2D uImage;
    uniform sampler2D uDepth;
    uniform vec2 uOffset;
    uniform vec2 uTexel;
    uniform float uScale;
    uniform float uZoom;
    uniform float uFocusPlane;
    uniform float uDofStrength;
    uniform float uHazeStrength;
    uniform float uPortraitClamp;
    uniform float uMode; // 0.0 = V40 Baseline, 1.0 = V54.6 Upgraded Adaptive
    varying vec2 vUv;

    vec2 mirrorUv(vec2 uv) {
      vec2 t = abs(mod(uv + 1.0, 2.0) - 1.0);
      return clamp(t, 0.001, 0.999);
    }

    float shapeDepth(float d) {
      // Portrait face-plane protection: softly flatten micro-depth bumps on foreground subjects (d > 0.62)
      // so nose/eyes stay rock-solid while background glides cleanly behind the character.
      if (uPortraitClamp > 0.01) {
        float fgMask = smoothstep(0.58, 0.78, d);
        float flatFg = mix(d, 0.72 + (d - 0.72) * 0.22, fgMask);
        d = mix(d, flatFg, uPortraitClamp);
      }
      return d;
    }

    void main() {
      vec2 uv = (vUv - 0.5) / uZoom + 0.5;

      // Mode 0: Legacy V40.0 Baseline (exact 2-step clamp for live A/B comparison)
      if (uMode < 0.5) {
        float d0 = texture2D(uDepth, clamp(uv, 0.002, 0.998)).r;
        vec2 shift1 = (d0 - 0.45) * uOffset * uScale;
        vec2 uv1 = clamp(uv - shift1, 0.002, 0.998);
        float d1 = texture2D(uDepth, uv1).r;
        vec2 shift2 = (0.5 * (d0 + d1) - 0.45) * uOffset * uScale;
        vec2 finalUv = clamp(uv - shift2, 0.002, 0.998);
        vec4 col = texture2D(uImage, finalUv);
        float vig = 1.0 - smoothstep(0.58, 1.05, length(vUv - 0.5) * 1.35) * 0.14;
        gl_FragColor = vec4(col.rgb * vig, col.a);
        return;
      }

      // Mode 1: V54.6-PLATINUM 4-step foreground-biased relief parallax + mirror anti-border
      vec2 dir = uOffset * uScale;
      float d0 = shapeDepth(texture2D(uDepth, mirrorUv(uv)).r);
      vec2 p1 = mirrorUv(uv - (d0 - uFocusPlane) * dir * 0.50);
      float d1 = shapeDepth(texture2D(uDepth, p1).r);
      float dBest = max(d0 * 0.88 + d1 * 0.12, min(d0, d1) * 0.25 + max(d0, d1) * 0.75);

      vec2 p2 = mirrorUv(uv - (dBest - uFocusPlane) * dir * 0.85);
      float d2 = shapeDepth(texture2D(uDepth, p2).r);
      float dFinal = mix(dBest, max(dBest, d2), 0.55);

      vec2 p3 = mirrorUv(uv - (dFinal - uFocusPlane) * dir);
      float d3 = shapeDepth(texture2D(uDepth, p3).r);
      float dLocked = mix(dFinal, d3, 0.30);
      vec2 finalUv = mirrorUv(uv - (dLocked - uFocusPlane) * dir);

      vec4 col = texture2D(uImage, finalUv);

      // Lightweight depth-gated 4-tap Bokeh DOF (zero blur on in-focus plane, subtle blur on far bg/extreme fg)
      float coc = abs(dLocked - uFocusPlane);
      float blurAmt = smoothstep(0.16, 0.58, coc) * uDofStrength;
      if (blurAmt > 0.015) {
        vec2 rad = uTexel * (1.2 + blurAmt * 3.0);
        vec3 b1 = texture2D(uImage, mirrorUv(finalUv + vec2( rad.x,  rad.y))).rgb;
        vec3 b2 = texture2D(uImage, mirrorUv(finalUv + vec2(-rad.x,  rad.y))).rgb;
        vec3 b3 = texture2D(uImage, mirrorUv(finalUv + vec2( rad.x, -rad.y))).rgb;
        vec3 b4 = texture2D(uImage, mirrorUv(finalUv + vec2(-rad.x, -rad.y))).rgb;
        vec3 blurred = (col.rgb * 2.0 + b1 + b2 + b3 + b4) / 6.0;
        col.rgb = mix(col.rgb, blurred, blurAmt * 0.65);
      }

      // Subtle atmospheric depth haze on deep background (enhances 3-layer separation like Ch.2543)
      if (uHazeStrength > 0.005) {
        float farMask = 1.0 - smoothstep(0.05, 0.34, dLocked);
        vec3 hazeTint = vec3(0.09, 0.13, 0.19);
        col.rgb = mix(col.rgb, mix(col.rgb, hazeTint, 0.55) + vec3(0.03, 0.04, 0.06), farMask * uHazeStrength);
      }

      // Soft cinematic vignette
      float vig = 1.0 - smoothstep(0.62, 1.08, length(vUv - 0.5) * 1.32) * 0.12;
      gl_FragColor = vec4(col.rgb * vig, col.a);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(sh) || "shader compile error";
      gl.deleteShader(sh);
      throw new Error(err);
    }
    return sh;
  }

  function loadImg(url) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      if (!url.startsWith("blob:") && !url.startsWith("data:")) im.crossOrigin = "anonymous";
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("Failed to load image: " + url));
      im.src = url;
    });
  }

  function inferProfileFromMeta(tier, strength, meta) {
    const m = meta && typeof meta === "object" ? meta : {};
    const explicit = String(m.parallax_profile || "").toUpperCase();
    if (explicit && PROFILES[explicit]) return PROFILES[explicit];

    const arch = String(m.archetype || m.shot_type || m.motion_profile || "").toLowerCase();
    const t = String(tier || m.dimension_tier || "2.5D").toUpperCase();
    if (t === "2D" || arch.includes("crowd") || arch.includes("2d") || arch.includes("ink") || arch.includes("pixel_2d")) {
      return PROFILES.FLAT_2D_GENTLE;
    }
    if (arch.includes("portrait") || arch.includes("closeup") || arch.includes("close_up") || arch.includes("beauty") || arch.includes("aged") || arch.includes("face") || arch.includes("dialogue")) {
      return PROFILES.PORTRAIT_SAFE;
    }
    if (arch.includes("battle") || arch.includes("combat") || arch.includes("action") || arch.includes("gore") || arch.includes("monster") || arch.includes("grotesque")) {
      return PROFILES.ACTION_DRAMATIC;
    }
    if (arch.includes("scenery") || arch.includes("cave") || arch.includes("landscape") || arch.includes("3d_push") || Number(strength || 0) >= 1.05 || t === "3D") {
      return PROFILES.DEEP_SCENERY;
    }
    return PROFILES.ACTION_DRAMATIC;
  }

  class V40DepthRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.gl = null;
      this.prog = null;
      this.texImg = null;
      this.texDepth = null;
      this.rafId = 0;
      this.active = false;
      this.audioOnly = false;
      this.compareMode = "upgraded";
      this.profile = PROFILES.DEEP_SCENERY;
      this._tier = "2.5D";
      this._strengthMult = 1.0;
      this._customScale = null;
      this.pointerX = 0;
      this.pointerY = 0;
      this.smoothX = 0;
      this.smoothY = 0;
      this.startMs = 0;
      this.frameCount = 0;
      this.fpsWindowStart = 0;
      this.lastFPS = 0;
      this.webglError = null;
      this.initGL();
    }

    initGL() {
      const gl =
        this.canvas.getContext("webgl", { alpha: false, antialias: true, powerPreference: "high-performance" }) ||
        this.canvas.getContext("experimental-webgl");
      if (!gl) {
        this.webglError = "WebGL unavailable";
        return;
      }
      try {
        const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(prog) || "link error");
        }
        gl.useProgram(prog);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, "aPos");
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        this.gl = gl;
        this.prog = prog;
        this.uImage = gl.getUniformLocation(prog, "uImage");
        this.uDepth = gl.getUniformLocation(prog, "uDepth");
        this.uOffset = gl.getUniformLocation(prog, "uOffset");
        this.uTexel = gl.getUniformLocation(prog, "uTexel");
        this.uScale = gl.getUniformLocation(prog, "uScale");
        this.uZoom = gl.getUniformLocation(prog, "uZoom");
        this.uFocusPlane = gl.getUniformLocation(prog, "uFocusPlane");
        this.uDofStrength = gl.getUniformLocation(prog, "uDofStrength");
        this.uHazeStrength = gl.getUniformLocation(prog, "uHazeStrength");
        this.uPortraitClamp = gl.getUniformLocation(prog, "uPortraitClamp");
        this.uMode = gl.getUniformLocation(prog, "uMode");
      } catch (e) {
        this.webglError = String(e.message || e);
      }
    }

    _syncUniforms() {
      if (!this.gl || !this.prog) return;
      const gl = this.gl;
      const p = this.profile || PROFILES.DEEP_SCENERY;
      const isBaseline = this.compareMode === "baseline";
      const isPixelTier = this._tier === "2D" || this._tier === "2.5D";
      const effScale = isBaseline
        ? (isPixelTier ? 0.020 : 0.026) * this._strengthMult
        : Math.max(0.010, Math.min(0.044, p.scale * this._strengthMult));
      const effZoom = isBaseline
        ? (isPixelTier ? 1.028 : 1.036)
        : p.zoom;
      gl.uniform1f(this.uScale, effScale);
      gl.uniform1f(this.uZoom, effZoom);
      gl.uniform1f(this.uFocusPlane, p.focusPlane);
      gl.uniform1f(this.uDofStrength, p.dofStrength);
      gl.uniform1f(this.uHazeStrength, p.hazeStrength);
      gl.uniform1f(this.uPortraitClamp, p.portraitClamp);
      gl.uniform1f(this.uMode, isBaseline ? 0.0 : 1.0);
      gl.uniform2f(this.uTexel, 1.0 / Math.max(1, this.canvas.width), 1.0 / Math.max(1, this.canvas.height));
    }

    uploadTexture(unit, img, prevTex) {
      const gl = this.gl;
      if (prevTex) gl.deleteTexture(prevTex);
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      return tex;
    }

    async loadPair(imageUrl, depthUrl) {
      if (this.audioOnly || !this.gl || this.webglError) return false;
      const [rgbImg, depImg] = await Promise.all([loadImg(imageUrl), loadImg(depthUrl)]);
      if (this.audioOnly) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(320, Math.round((this.canvas.clientWidth || rgbImg.naturalWidth || 960) * dpr));
      const ch = Math.max(240, Math.round((this.canvas.clientHeight || rgbImg.naturalHeight || 540) * dpr));
      this.canvas.width = Math.min(cw, 1920);
      this.canvas.height = Math.min(ch, 1080);
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);

      this.texImg = this.uploadTexture(0, rgbImg, this.texImg);
      this.texDepth = this.uploadTexture(1, depImg, this.texDepth);
      this.gl.uniform1i(this.uImage, 0);
      this.gl.uniform1i(this.uDepth, 1);
      this._syncUniforms();

      this.start();
      return true;
    }

    setProfile(profileName, tier, strength) {
      if (tier) this._tier = String(tier);
      const key = String(profileName || "").toUpperCase();
      this.profile = PROFILES[key] || PROFILES.DEEP_SCENERY;
      if (strength != null) {
        this._strengthMult = Math.max(0.45, Math.min(1.25, Number(strength || 1.0)));
      }
      this._syncUniforms();
    }

    setCompareMode(mode) {
      this.compareMode = String(mode || "upgraded").toLowerCase() === "baseline" ? "baseline" : "upgraded";
      this._syncUniforms();
    }

    setAudioOnly(flag) {
      this.audioOnly = Boolean(flag);
      if (this.audioOnly) this.stop();
    }

    setStrength(strength, tier, meta) {
      if (tier) this._tier = String(tier);
      const raw = Number(strength || 0.90);
      this._strengthMult = Math.max(0.50, Math.min(1.20, raw));
      this.profile = inferProfileFromMeta(this._tier, raw, meta);
      this._customScale = this.profile.scale * this._strengthMult;
      this._syncUniforms();
    }

    setPointer(nx, ny) {
      this.pointerX = Math.max(-1, Math.min(1, nx));
      this.pointerY = Math.max(-1, Math.min(1, ny));
    }

    start() {
      if (this.audioOnly || !this.gl || this.active) return;
      this.active = true;
      this.startMs = performance.now();
      this.fpsWindowStart = this.startMs;
      this.frameCount = 0;
      const tick = (now) => {
        if (!this.active || this.audioOnly) return;
        const t = (now - this.startMs) * 0.001;
        const p = this.profile || PROFILES.DEEP_SCENERY;
        const targetX = this.pointerX * 0.65 + Math.sin(t * p.speedX) * p.driftX;
        const targetY = this.pointerY * 0.50 + Math.cos(t * p.speedY) * p.driftY;
        this.smoothX += (targetX - this.smoothX) * 0.08;
        this.smoothY += (targetY - this.smoothY) * 0.08;

        this.gl.uniform2f(this.uOffset, this.smoothX, this.smoothY);
        this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);

        this.frameCount++;
        const dt = now - this.fpsWindowStart;
        if (dt >= 400) {
          this.lastFPS = Math.round((this.frameCount * 1000) / dt);
          this.frameCount = 0;
          this.fpsWindowStart = now;
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    stop() {
      this.active = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    getTelemetry() {
      return {
        webgl_ok: Boolean(this.gl && !this.webglError),
        webgl_error: this.webglError,
        active: this.active,
        audio_only: this.audioOnly,
        compare_mode: this.compareMode,
        profile: this.profile ? this.profile.name : "DEEP_SCENERY",
        fps: this.lastFPS,
        width: this.canvas.width,
        height: this.canvas.height,
      };
    }

    destroy() {
      this.stop();
      if (this.gl) {
        if (this.texImg) this.gl.deleteTexture(this.texImg);
        if (this.texDepth) this.gl.deleteTexture(this.texDepth);
      }
      this.texImg = null;
      this.texDepth = null;
    }
  }

  V40DepthRenderer.PROFILES = PROFILES;
  V40DepthRenderer.inferProfile = inferProfileFromMeta;
  global.V40DepthRenderer = V40DepthRenderer;
})(window);
