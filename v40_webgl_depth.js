/* AKI Reader V40.0 FINAL FREEZE — Pure-JS Zero-Dependency WebGL 2.5D Depth Displacement Shader (< 6 KB, strict CSP) */
(function (global) {
  "use strict";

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
    uniform float uScale;
    uniform float uZoom;
    varying vec2 vUv;

    void main() {
      vec2 uv = (vUv - 0.5) / uZoom + 0.5;
      float d0 = texture2D(uDepth, clamp(uv, 0.002, 0.998)).r;
      vec2 shift1 = (d0 - 0.45) * uOffset * uScale;
      vec2 uv1 = clamp(uv - shift1, 0.002, 0.998);
      float d1 = texture2D(uDepth, uv1).r;
      vec2 shift2 = (0.5 * (d0 + d1) - 0.45) * uOffset * uScale;
      vec2 finalUv = clamp(uv - shift2, 0.002, 0.998);
      vec4 col = texture2D(uImage, finalUv);
      float vig = 1.0 - smoothstep(0.58, 1.05, length(vUv - 0.5) * 1.35) * 0.14;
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

  class V40DepthRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.gl = null;
      this.prog = null;
      this.texImg = null;
      this.texDepth = null;
      this.rafId = 0;
      this.active = false;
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
      const gl = this.canvas.getContext("webgl", { alpha: false, antialias: true, powerPreference: "high-performance" }) ||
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
        this.uScale = gl.getUniformLocation(prog, "uScale");
        this.uZoom = gl.getUniformLocation(prog, "uZoom");
      } catch (e) {
        this.webglError = String(e.message || e);
      }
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
      if (!this.gl || this.webglError) return false;
      const [rgbImg, depImg] = await Promise.all([loadImg(imageUrl), loadImg(depthUrl)]);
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
      // ADR-V54 M02: Pixel-safe zoom cap (1.028 for 2D/2.5D pixel tiers, 1.036 for 3D) to avoid clipping heads/edges
      const isPixelTier = this._tier === "2D" || this._tier === "2.5D";
      const safeScale = this._customScale != null ? this._customScale : (isPixelTier ? 0.022 : 0.028);
      const safeZoom = isPixelTier ? 1.028 : 1.036;
      this.gl.uniform1f(this.uScale, safeScale);
      this.gl.uniform1f(this.uZoom, safeZoom);

      this.start();
      return true;
    }

    setStrength(strength, tier) {
      if (tier) this._tier = String(tier);
      const isPixelTier = this._tier === "2D" || this._tier === "2.5D";
      const clamped = Math.max(0.3, Math.min(1.25, Number(strength || 0.85)));
      this._customScale = (isPixelTier ? 0.020 : 0.026) * clamped;
      if (this.gl && this.uScale && this.uZoom) {
        this.gl.uniform1f(this.uScale, this._customScale);
        this.gl.uniform1f(this.uZoom, isPixelTier ? 1.028 : 1.036);
      }
    }

    setPointer(nx, ny) {
      this.pointerX = Math.max(-1, Math.min(1, nx));
      this.pointerY = Math.max(-1, Math.min(1, ny));
    }

    start() {
      if (!this.gl || this.active) return;
      this.active = true;
      this.startMs = performance.now();
      this.fpsWindowStart = this.startMs;
      this.frameCount = 0;
      const tick = (now) => {
        if (!this.active) return;
        const t = (now - this.startMs) * 0.001;
        const targetX = this.pointerX * 0.65 + Math.sin(t * 0.65) * 0.45;
        const targetY = this.pointerY * 0.5 + Math.cos(t * 0.48) * 0.28;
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

  global.V40DepthRenderer = V40DepthRenderer;
})(window);
