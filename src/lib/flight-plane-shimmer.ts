// 2D 欧氏有符号距离场（SDF）+ WebGL2 流光渲染器：
// 直接从页面已加载的 plane.webp 透明通道生成轮廓距离场，实现“内部不规则扩散 + 触边轮廓收束”的 18:06 日落棱镜流光。

const CANVAS_PAD = 0.1; // 与 .fh-shimmer-canvas 的 inset: -10% 严格一致，避免外轮廓辉光被裁切

const VS_SRC = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FS_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_mask;
uniform vec2 u_aspect;
uniform vec2 u_centroid;
uniform float u_time;
uniform int u_chargeToDay;
uniform float u_charge;
uniform int u_waveCount;
uniform vec4 u_waves[4]; // xy = origin UV, z = progress (0..1), w = signed intensity (>0 dusk, <0 toDay)

vec3 duskPrism(float t, float toDay) {
  float s = fract(t);
  if (toDay > 0.5) {
    vec3 c0 = vec3(0.18, 0.62, 1.00);
    vec3 c1 = vec3(0.45, 0.93, 1.00);
    vec3 c2 = vec3(1.00, 0.96, 0.82);
    vec3 c3 = vec3(1.00, 0.85, 0.34);
    vec3 a = mix(c0, c1, smoothstep(0.0, 0.35, s));
    vec3 b = mix(a, c2, smoothstep(0.32, 0.68, s));
    return mix(b, c3, smoothstep(0.66, 1.0, s));
  }
  vec3 c0 = vec3(0.42, 0.22, 0.82);
  vec3 c1 = vec3(0.94, 0.24, 0.52);
  vec3 c2 = vec3(1.00, 0.52, 0.18);
  vec3 c3 = vec3(1.00, 0.89, 0.44);
  vec3 a = mix(c0, c1, smoothstep(0.0, 0.33, s));
  vec3 b = mix(a, c2, smoothstep(0.30, 0.68, s));
  return mix(b, c3, smoothstep(0.65, 1.0, s));
}

vec3 samplePrism(float phase, float angle, float flow, float d, float toDay) {
  float t = 0.5 + 0.48 * sin(angle * 0.75 + phase * 2.5 + flow * 0.35 + d * 4.5);
  return duskPrism(t, toDay);
}

void main() {
  vec4 tex = texture(u_mask, v_uv);
  float alpha = tex.r;
  float sdf = (tex.g - 0.5) * 2.0;
  float inside = smoothstep(0.06, 0.58, alpha);
  float lum = tex.b;

  vec3 totalRgb = vec3(0.0);
  float totalA = 0.0;

  if (u_charge > 0.01) {
    float pulse = 0.7 + 0.3 * sin(u_time * 13.0);
    float rimBand = exp(-abs(sdf - 0.008) * 30.0) * smoothstep(-0.22, 0.14, sdf);
    float rimOuter = exp(-max(0.0, sdf) * 13.0) * step(-0.02, sdf);
    float cAng = atan(v_uv.y - u_centroid.y, (v_uv.x - u_centroid.x) * u_aspect.x);
    vec3 cCol = samplePrism(u_time * 1.4, cAng, sin(cAng * 4.0 + u_time * 5.0), 0.0, float(u_chargeToDay));
    float cStrength = u_charge * pulse * (rimBand * 0.92 + rimOuter * 0.38);
    totalRgb += (cCol + vec3(0.32, 0.28, 0.22) * rimBand) * cStrength;
    totalA += cStrength * 0.94;
  }

  for (int i = 0; i < 4; i++) {
    if (i >= u_waveCount) break;
    vec4 w = u_waves[i];
    float p = clamp(w.z, 0.0, 1.0);
    float waveToDay = w.w < 0.0 ? 1.0 : 0.0;
    float intensity = abs(w.w);
    float env = smoothstep(0.0, 0.06, p) * pow(1.0 - p, 1.25);
    if (env <= 0.001) continue;

    vec2 delta = (v_uv - w.xy) * u_aspect;
    float dist = length(delta);
    float a = atan(delta.y, delta.x);
    float spread = smoothstep(0.0, 0.52, p);

    float flow = sin(5.0 * a - 4.4 * p)
               + 0.56 * sin(9.0 * a + 6.4 * p)
               + 0.32 * sin(13.0 * a - 3.2 * p);
    float radius = p * 1.28 * u_aspect.x;
    float d = dist - radius + spread * (0.064 * flow + 0.018 * sin(17.0 * a + flow * 2.2));

    vec3 col = samplePrism(p, a, flow, d, waveToDay);

    float core = exp(-abs(d) * 52.0);
    float echo = exp(-abs(d + 0.084 * spread + 0.026 * sin(7.0 * a - p * 5.4) * spread) * 30.0);
    float halo = exp(-abs(d) * 7.2);
    float azMod = 0.78 + 0.22 * cos(3.0 * a + p * 4.5 + flow);
    float wAlpha = inside * env * intensity * azMod * 0.92 * (core * 1.12 + echo * 0.58 + halo * 0.46);
    float paintMod = mix(0.86, 1.14, 1.0 - lum * 0.35);
    vec3 wRgb = mix(col, vec3(1.0, 0.98, 0.93), core * 0.68) * paintMod;
    totalRgb += wRgb * wAlpha;
    totalA += wAlpha;

    float rimLine = exp(-abs(sdf - 0.008) * 34.0);
    float rimOuter = exp(-max(0.0, sdf) * 13.0) * smoothstep(-0.08, 0.02, sdf);
    float hitFront = exp(-abs(d) * 11.5) + 0.36 * exp(-max(0.0, -d) * 4.0) * smoothstep(-0.26, 0.02, d);
    float catchAlpha = env * intensity * hitFront * (rimLine * 1.16 + rimOuter * 0.48);
    vec3 catchRgb = mix(col, vec3(1.0, 0.97, 0.89), rimLine * 0.6);
    totalRgb += catchRgb * catchAlpha;
    totalA += catchAlpha;
  }

  float outA = clamp(totalA, 0.0, 0.96);
  if (outA <= 0.002) {
    outColor = vec4(0.0);
    return;
  }
  vec3 finalRgb = totalRgb / max(totalA, 0.001);
  outColor = vec4(finalRgb * outA, outA);
}`;

type SdfTextureData = {
  width: number;
  height: number;
  data: Uint8Array;
  centroid: readonly [number, number];
};

type ShimmerWave = {
  u: number;
  v: number;
  progress: number;
  duration: number;
  intensity: number;
  toDay: boolean;
};

type Uniforms = {
  mask: WebGLUniformLocation | null;
  aspect: WebGLUniformLocation | null;
  centroid: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  chargeToDay: WebGLUniformLocation | null;
  charge: WebGLUniformLocation | null;
  waveCount: WebGLUniformLocation | null;
  waves: WebGLUniformLocation | null;
};

export type PlaneShimmerSpawnOptions = {
  duration?: number;
  intensity?: number;
  toDay?: boolean;
};

export type PlaneShimmerHandle = {
  spawn: (localU: number, localV: number, options?: PlaneShimmerSpawnOptions) => void;
  setCharge: (level: number, toDay?: boolean) => void;
  resize: () => void;
};

// Felzenszwalb-Huttenlocher 1D 抛物线精确欧氏距离变换
function edt1d(f: Float32Array, n: number): Float32Array {
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  const d = new Float32Array(n);
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;

  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const r = v[k];
      s = (f[q] + q * q - (f[r] + r * r)) / (2 * q - 2 * r);
      if (s > z[k]) {
        break;
      }
      k--;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) {
      k++;
    }
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
  return d;
}

function edt2d(grid: Float32Array, w: number, h: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const col = new Float32Array(h);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      col[y] = grid[y * w + x];
    }
    const res = edt1d(col, h);
    for (let y = 0; y < h; y++) {
      tmp[y * w + x] = res[y];
    }
  }

  const out = new Float32Array(w * h);
  const row = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      row[x] = tmp[y * w + x];
    }
    const res = edt1d(row, w);
    for (let x = 0; x < w; x++) {
      out[y * w + x] = Math.sqrt(res[x]);
    }
  }
  return out;
}

function buildPlaneMaskAndSDF(img: HTMLImageElement): SdfTextureData | null {
  const w = 256;
  const h = Math.max(128, Math.round((w * img.naturalHeight) / Math.max(1, img.naturalWidth)));
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const ctx = off.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return null;
  }

  const innerScale = 1 / (1 + CANVAS_PAD * 2);
  const padX = (w * (1 - innerScale)) / 2;
  const padY = (h * (1 - innerScale)) / 2;
  ctx.drawImage(img, padX, padY, w * innerScale, h * innerScale);
  const pixels = ctx.getImageData(0, 0, w, h).data;

  const INF = 1e9;
  const outsideSeed = new Float32Array(w * h);
  const insideSeed = new Float32Array(w * h);
  let sumX = 0;
  let sumY = 0;
  let count = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const a = pixels[idx * 4 + 3];
      if (a >= 110) {
        outsideSeed[idx] = 0;
        insideSeed[idx] = INF;
        sumX += x;
        sumY += y;
        count++;
      } else {
        outsideSeed[idx] = INF;
        insideSeed[idx] = 0;
      }
    }
  }

  const distOut = edt2d(outsideSeed, w, h);
  const distIn = edt2d(insideSeed, w, h);
  const maxRange = 22;
  const data = new Uint8Array(w * h * 4);

  for (let i = 0; i < w * h; i++) {
    const a = pixels[i * 4 + 3];
    const signed = distOut[i] > 0 ? distOut[i] : -distIn[i];
    const norm = Math.max(0, Math.min(1, 0.5 + signed / (2 * maxRange)));
    data[i * 4 + 0] = a;
    data[i * 4 + 1] = Math.round(norm * 255);
    data[i * 4 + 2] =
      (pixels[i * 4] * 0.3 + pixels[i * 4 + 1] * 0.59 + pixels[i * 4 + 2] * 0.11) | 0;
    data[i * 4 + 3] = 255;
  }

  return {
    width: w,
    height: h,
    data,
    centroid: count > 0 ? [sumX / count / w, sumY / count / h] : [0.5, 0.5],
  };
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) {
    return null;
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createPlaneShimmer(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  signal: AbortSignal,
): PlaneShimmerHandle {
  let gl: WebGL2RenderingContext | null = null;
  let program: WebGLProgram | null = null;
  let maskTex: WebGLTexture | null = null;
  let uniforms: Uniforms | null = null;
  let sdfInfo: SdfTextureData | null = null;
  let ctx2d: CanvasRenderingContext2D | null = null;
  let mode: "none" | "webgl2" | "2d" = "none";

  const waves: ShimmerWave[] = [];
  const packedWaves = new Float32Array(16);
  let chargeLevel = 0;
  let chargeTarget = 0;
  let chargeToDay = 0;
  let raf = 0;
  let lastTs = 0;
  let clock = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) {
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextW = Math.round(rect.width * dpr);
    const nextH = Math.round(rect.height * dpr);
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
  }

  function initWebGL(): boolean {
    try {
      const ctx = canvas.getContext("webgl2", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        depth: false,
        powerPreference: "low-power",
      });
      if (!ctx) {
        return false;
      }
      const vs = compileShader(ctx, ctx.VERTEX_SHADER, VS_SRC);
      const fs = compileShader(ctx, ctx.FRAGMENT_SHADER, FS_SRC);
      if (!vs || !fs) {
        if (vs) {
          ctx.deleteShader(vs);
        }
        if (fs) {
          ctx.deleteShader(fs);
        }
        return false;
      }
      const prog = ctx.createProgram();
      if (!prog) {
        ctx.deleteShader(vs);
        ctx.deleteShader(fs);
        return false;
      }
      ctx.attachShader(prog, vs);
      ctx.attachShader(prog, fs);
      ctx.linkProgram(prog);
      ctx.deleteShader(vs);
      ctx.deleteShader(fs);
      if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) {
        ctx.deleteProgram(prog);
        return false;
      }

      const sdf = buildPlaneMaskAndSDF(img);
      if (!sdf) {
        ctx.deleteProgram(prog);
        return false;
      }
      const tex = ctx.createTexture();
      if (!tex) {
        ctx.deleteProgram(prog);
        return false;
      }
      ctx.bindTexture(ctx.TEXTURE_2D, tex);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.LINEAR);
      ctx.texImage2D(
        ctx.TEXTURE_2D,
        0,
        ctx.RGBA,
        sdf.width,
        sdf.height,
        0,
        ctx.RGBA,
        ctx.UNSIGNED_BYTE,
        sdf.data,
      );

      gl = ctx;
      program = prog;
      maskTex = tex;
      sdfInfo = sdf;
      uniforms = {
        mask: ctx.getUniformLocation(prog, "u_mask"),
        aspect: ctx.getUniformLocation(prog, "u_aspect"),
        centroid: ctx.getUniformLocation(prog, "u_centroid"),
        time: ctx.getUniformLocation(prog, "u_time"),
        chargeToDay: ctx.getUniformLocation(prog, "u_chargeToDay"),
        charge: ctx.getUniformLocation(prog, "u_charge"),
        waveCount: ctx.getUniformLocation(prog, "u_waveCount"),
        waves: ctx.getUniformLocation(prog, "u_waves[0]"),
      };
      mode = "webgl2";
      return true;
    } catch {
      return false;
    }
  }

  function ensureReady() {
    if (mode !== "none" || signal.aborted) {
      return;
    }
    if (!img.complete || img.naturalWidth === 0) {
      return;
    }
    if (!initWebGL()) {
      ctx2d = canvas.getContext("2d");
      mode = ctx2d ? "2d" : "none";
    }
    resize();
  }

  function drawWebGL() {
    if (!gl || !program || !maskTex || !uniforms || !sdfInfo) {
      return;
    }
    resize();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (waves.length === 0 && chargeLevel <= 0.005) {
      return;
    }

    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.uniform1i(uniforms.mask, 0);
    gl.uniform2f(uniforms.aspect, canvas.width / Math.max(1, canvas.height), 1.0);
    gl.uniform2f(uniforms.centroid, sdfInfo.centroid[0], sdfInfo.centroid[1]);
    gl.uniform1f(uniforms.time, clock);
    gl.uniform1i(uniforms.chargeToDay, chargeToDay);
    gl.uniform1f(uniforms.charge, chargeLevel);
    gl.uniform1i(uniforms.waveCount, waves.length);

    packedWaves.fill(0);
    for (let i = 0; i < Math.min(4, waves.length); i++) {
      const w = waves[i];
      packedWaves[i * 4 + 0] = w.u;
      packedWaves[i * 4 + 1] = w.v;
      packedWaves[i * 4 + 2] = w.progress;
      packedWaves[i * 4 + 3] = w.toDay ? -w.intensity : w.intensity;
    }
    gl.uniform4fv(uniforms.waves, packedWaves);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function draw2D() {
    if (!ctx2d || !img.complete || img.naturalWidth === 0) {
      return;
    }
    resize();
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.clearRect(0, 0, w, h);
    if (waves.length === 0 && chargeLevel <= 0.01) {
      return;
    }

    const innerScale = 1 / (1 + CANVAS_PAD * 2);
    const padX = (w * (1 - innerScale)) / 2;
    const padY = (h * (1 - innerScale)) / 2;

    ctx2d.save();
    ctx2d.drawImage(img, padX, padY, w * innerScale, h * innerScale);
    ctx2d.globalCompositeOperation = "source-in";
    for (const wave of waves) {
      const cx = wave.u * w;
      const cy = wave.v * h;
      const r = wave.progress * Math.hypot(w, h) * 0.72;
      const alpha = Math.pow(1 - wave.progress, 1.3) * Math.min(1, wave.intensity * 0.78);
      const grad = ctx2d.createRadialGradient(
        cx,
        cy,
        Math.max(1, r * 0.65),
        cx,
        cy,
        Math.max(4, r),
      );
      grad.addColorStop(0, "rgba(255, 255, 255, 0)");
      grad.addColorStop(
        0.55,
        wave.toDay ? `rgba(82, 210, 255, ${alpha})` : `rgba(255, 114, 35, ${alpha})`,
      );
      grad.addColorStop(0.82, `rgba(255, 246, 210, ${alpha})`);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx2d.fillStyle = grad;
      ctx2d.fillRect(0, 0, w, h);
    }
    ctx2d.restore();
  }

  function tick(ts: number) {
    raf = 0;
    if (signal.aborted) {
      return;
    }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    clock += dt;

    for (let i = waves.length - 1; i >= 0; i--) {
      waves[i].progress += dt / waves[i].duration;
      if (waves[i].progress >= 1) {
        waves.splice(i, 1);
      }
    }
    chargeLevel += (chargeTarget - chargeLevel) * Math.min(1, dt * 10);

    if (mode === "webgl2") {
      drawWebGL();
    } else if (mode === "2d") {
      draw2D();
    }

    if (waves.length > 0 || chargeLevel > 0.008 || chargeTarget > 0.008) {
      raf = requestAnimationFrame(tick);
    } else {
      lastTs = 0;
      if (mode === "webgl2" && gl) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else if (ctx2d) {
        ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
  }

  function kickLoop() {
    if (!raf && !signal.aborted) {
      lastTs = 0;
      raf = requestAnimationFrame(tick);
    }
  }

  canvas.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      gl = null;
      program = null;
      maskTex = null;
      uniforms = null;
      mode = "none";
    },
    { signal },
  );

  signal.addEventListener("abort", () => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (gl) {
      if (maskTex) {
        gl.deleteTexture(maskTex);
      }
      if (program) {
        gl.deleteProgram(program);
      }
      gl = null;
      maskTex = null;
      program = null;
      uniforms = null;
    }
    waves.length = 0;
  });

  return {
    spawn(localU, localV, options = {}) {
      ensureReady();
      if (mode === "none") {
        return;
      }
      const innerScale = 1 / (1 + CANVAS_PAD * 2);
      const padFrac = (1 - innerScale) / 2;
      const u = padFrac + Math.max(0.06, Math.min(0.94, localU)) * innerScale;
      const v = padFrac + Math.max(0.06, Math.min(0.94, localV)) * innerScale;
      waves.push({
        u,
        v,
        progress: 0,
        duration: options.duration ?? 0.84,
        intensity: options.intensity ?? 1.15,
        toDay: options.toDay ?? false,
      });
      if (waves.length > 4) {
        waves.shift();
      }
      kickLoop();
    },
    setCharge(level, toDay) {
      ensureReady();
      chargeTarget = Math.max(0, Math.min(1, level));
      if (typeof toDay === "boolean") {
        chargeToDay = toDay ? 1 : 0;
      }
      if (chargeTarget > 0.01) {
        kickLoop();
      }
    },
    resize,
  };
}
