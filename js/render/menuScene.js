// The living ink painting behind the menu screens. Layers are painted once with the war table
// brushes, then a WebGL shader animates them: parallax, drifting mist, waving banners and birds.
// Without WebGL the painting is shown still.

import { CHU, HAN, INK, OCHRE, PAPER, between, gate, oval, paper, peak, pine, rampart, reseed, rock, tower, tuft, vignette, wash } from './ink.js';
import { pennant, squad } from './figures.js';

const FRAME_MS = 1000 / 30;

function paintLayers(width, height, density) {
  const portrait = height > width;
  const c = portrait ? Math.min(width * 0.4, height * 0.17) : Math.min(height * 0.27, width * 0.17);
  const fx = portrait ? width * 0.54 : width * 0.66;
  const ground = height * (portrait ? 0.49 : 0.58);

  const layer = (name, draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    const g = canvas.getContext('2d');
    g.scale(density, density);
    reseed('menu', name);
    draw(g);
    return canvas;
  };

  const sky = layer('sky', (g) => {
    paper(g, width, height);
    const glow = g.createLinearGradient(0, 0, 0, ground);
    glow.addColorStop(0, 'rgba(186,136,76,0.34)');
    glow.addColorStop(1, 'rgba(186,136,76,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, width, ground);
    const sun = [portrait ? width * 0.82 : width * 0.88, portrait ? height * 0.27 : height * 0.17];
    const disc = Array.from({ length: 28 }, (_, i) => [sun[0] + Math.cos((i / 28) * Math.PI * 2) * c * 0.21, sun[1] + Math.sin((i / 28) * Math.PI * 2) * c * 0.21]);
    wash(g, disc, CHU, 0.84, 10, 0.05);
    for (const [dx, h, alpha] of [[-2.6, 1.3, 0.2], [-0.9, 1.0, 0.16], [0.9, 1.45, 0.24], [2.4, 1.15, 0.18]]) {
      peak(g, fx + dx * c, ground - c * 0.35, c * 3, c * h, alpha);
    }
  });

  const mid = layer('mid', (g) => {
    peak(g, fx - c * 1.75, ground + c * 0.12, c * 3.1, c * 1.75, 0.62);
    peak(g, fx + c * 1.7, ground + c * 0.06, c * 3.4, c * 2.0, 0.7);
    peak(g, fx + c * 0.2, ground - c * 0.02, c * 2.6, c * 1.1, 0.3);
    peak(g, fx - c * 3.6, ground + c * 0.3, c * 2.8, c * 1.1, 0.4);
    wash(g, oval(fx - c * 0.6, ground - c * 0.02, c * 2.4, c * 0.24), PAPER, 0.9, 10, 0.4);
    wash(g, oval(fx + c * 1.8, ground - c * 0.1, c * 1.7, c * 0.18), PAPER, 0.8, 9, 0.4);
  });

  const fort = layer('fort', (g) => {
    wash(g, oval(fx, ground + c * 0.72, c * 3.2, c * 0.46), OCHRE, 0.55, 10, 0.3);
    const wall = c * 0.62;
    rampart(g, [[fx - c * 2.5, ground + c * 0.62], [fx - c * 1.6, ground + c * 0.34], [fx - c * 0.6, ground + c * 0.3]], wall, [0, 1]);
    rampart(g, [[fx + c * 0.6, ground + c * 0.3], [fx + c * 1.6, ground + c * 0.32], [fx + c * 2.7, ground + c * 0.56]], wall, [0, 1]);
    gate(g, fx, ground, c);
    tower(g, fx - c * 1.65, ground + c * 0.1, c * 0.6);
    tower(g, fx + c * 1.65, ground + c * 0.08, c * 0.6);
    for (const [dx, dy, s] of [[-2.55, 0.62, 0.72], [-2.25, 0.78, 0.5], [2.6, 0.66, 0.8], [2.28, 0.82, 0.52], [-1.05, 0.56, 0.3], [1.12, 0.58, 0.34]]) {
      pine(g, fx + dx * c, ground + dy * c, s * c);
    }
  });

  const banners = [
    [fx - c * 0.02, ground - c * 0.9, c * 0.58],
    [fx - c * 1.66, ground - c * 0.17, c * 0.46],
    [fx + c * 1.66, ground - c * 0.19, c * 0.46],
  ];
  const flags = layer('flags', (g) => {
    for (const [x, y, h] of banners) pennant(g, x, y, h, CHU);
  });

  const fore = layer('fore', (g) => {
    const line = ground + c * 0.88;
    wash(g, oval(fx - c * 0.9, line + c * 0.24, c * 1.7, c * 0.2), INK, 0.2, 8, 0.4);
    const army = [
      ['CAVALRY', -2.15, 0.02],
      ['INFANTRY', -1.6, -0.1],
      ['ARCHER', -1.12, 0.04],
      ['INFANTRY', -0.62, -0.08],
      ['SIEGE_RAM', -0.06, -0.16],
      ['INFANTRY', 0.5, 0.02],
    ];
    for (const [type, dx, dy] of army) squad(g, type, 'HAN', fx + dx * c, line + dy * c, c * 0.46, Math.round(dx * 10));
    pennant(g, fx - c * 2.5, line + c * 0.16, c * 0.8, HAN);
    for (const [dx, dy, s] of [[1.3, 0.42, 0.3], [1.72, 0.3, 0.2], [-2.95, 0.34, 0.34], [2.35, 0.5, 0.26]]) rock(g, fx + dx * c, line + dy * c, s * c);
    for (let i = 0; i < 70; i++) tuft(g, fx + between(-3, 3) * c, line + between(0.1, 0.7) * c, c * 0.08);
    pine(g, width - c * 0.22, height * 0.96, c * 1.5);
    pine(g, width - c * 0.75, height * 0.99, c * 0.9);
    vignette(g, width, height, 0.24);
  });

  const rects = banners.map(([x, y, h]) => [x / width, (y - h) / height, (x + h * 0.62) / width, (y - h * 0.6) / height]);
  return { layers: [sky, mid, fort, flags, fore], rects };
}

const VERTEX = `
attribute vec2 p;
varying vec2 uv;
void main() {
  uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
varying vec2 uv;
uniform sampler2D sky, mid, fort, flags, fore;
uniform float time, reveal;
uniform vec2 pointer, res;
uniform vec4 banner[3];

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
vec2 depth(vec2 p, float d) {
  return (p - 0.5) * 0.975 + 0.5 + vec2(pointer.x + sin(time * 0.11) * 0.45, pointer.y * 0.5) * d;
}
vec3 over(vec3 base, vec4 top) { return top.rgb + base * (1.0 - top.a); }
vec3 mist(vec3 c, float level, float speed, float amount) {
  float band = smoothstep(0.2, 0.0, abs(uv.y - level));
  float cloud = smoothstep(0.34, 0.82, fbm(vec2(uv.x * res.x / res.y * 2.2 - time * speed, uv.y * 7.0)));
  return mix(c, vec3(0.945, 0.914, 0.839), band * cloud * amount);
}

void main() {
  vec2 breathe = vec2(noise(uv * 5.0 + time * 0.07), noise(uv * 5.0 - time * 0.06)) - 0.5;
  vec3 c = texture2D(sky, depth(uv, 0.002) + breathe * 0.0015).rgb;
  c = over(c, texture2D(mid, depth(uv, 0.005) + breathe * 0.0025));
  c = mist(c, 0.52, 0.035, 0.85);
  c = over(c, texture2D(fort, depth(uv, 0.009)));

  vec2 f = depth(uv, 0.009);
  for (int i = 0; i < 3; i++) {
    vec4 r = banner[i];
    float h = r.w - r.y;
    float k = (f.x - r.x) / (r.z - r.x);
    if (k > 0.0 && k < 1.5 && f.y > r.y - h * 0.5 && f.y < r.w + h * 0.5) {
      f.y += sin(k * 6.0 - time * 4.2 + float(i) * 2.0) * h * 0.14 * min(k, 1.0);
    }
  }
  c = over(c, texture2D(flags, f));
  c = mist(c, 0.72, -0.022, 0.62);
  c = over(c, texture2D(fore, depth(uv, 0.015)));

  float ratio = res.x / res.y;
  for (int i = 0; i < 5; i++) {
    float n = float(i);
    vec2 at = vec2(fract(time * 0.011 + n * 0.031 + hash(vec2(n, 3.0)) * 0.08) * 1.3 - 0.15,
                   0.15 + hash(vec2(n, 7.0)) * 0.09 + sin(time * 0.5 + n) * 0.006);
    vec2 d = (uv - at) * vec2(ratio, 1.0);
    float span = 0.011 + hash(vec2(n, 1.0)) * 0.006;
    float flap = 0.35 + 0.5 * sin(time * 5.0 + n * 1.7);
    float wing = abs(d.y + abs(d.x) * flap - d.x * d.x * 22.0);
    float shape = smoothstep(0.0026, 0.0006, wing) * step(abs(d.x), span);
    c = mix(c, vec3(0.08, 0.067, 0.063), shape * 0.75);
  }

  float spread = fbm(uv * vec2(ratio, 1.0) * 3.2);
  float shown = smoothstep(spread - 0.1, spread + 0.02, reveal * 1.15);
  gl_FragColor = vec4(mix(vec3(0.914, 0.875, 0.788), c, shown), 1.0);
}`;

function createProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

export class MenuScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    this.program = null;
    this.textures = [];
    this.pointer = [0, 0];
    this.eased = [0, 0];
    this.running = false;
    this.size = '';
    this.startedAt = 0;
    this.lastDraw = 0;

    if (this.gl) this._setup();
    window.addEventListener('pointermove', (e) => {
      this.pointer = [e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5];
    });
    window.addEventListener('resize', () => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => this.running && this._paint(), 160);
    });
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.size = '';
      this._setup();
      if (this.running) this._paint();
    });
  }

  _setup() {
    const { gl } = this;
    this.program = createProgram(gl);
    if (!this.program) return;
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(this.program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    this.uniforms = {};
    for (const name of ['time', 'reveal', 'pointer', 'res', 'banner[0]']) this.uniforms[name] = gl.getUniformLocation(this.program, name);
    this.textures = ['sky', 'mid', 'fort', 'flags', 'fore'].map((name, unit) => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const [key, value] of [
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      ]) {
        gl.texParameteri(gl.TEXTURE_2D, key, value);
      }
      gl.uniform1i(gl.getUniformLocation(this.program, name), unit);
      return texture;
    });
  }

  _paint() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    const size = `${width}x${height}@${density}`;
    if (size !== this.size) {
      // A phone toolbar sliding in or out only stretches the painting.
      const [w0, h0] = this.painted || [0, 0];
      if (w0 === width && Math.abs(h0 - height) < 120) return;
      this.size = size;
      this.painted = [width, height];
      const { layers, rects } = paintLayers(width, height, density);
      this.canvas.width = layers[0].width;
      this.canvas.height = layers[0].height;
      if (this.program) {
        const { gl } = this;
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        layers.forEach((source, unit) => {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        });
        gl.uniform2f(this.uniforms.res, width, height);
        gl.uniform4fv(this.uniforms['banner[0]'], new Float32Array(rects.flat()));
      } else {
        const g = this.canvas.getContext('2d');
        if (g) for (const source of layers) g.drawImage(source, 0, 0);
      }
    }
  }

  _draw(now) {
    if (!this.program) return;
    const { gl } = this;
    const elapsed = (now - this.startedAt) / 1000;
    this.eased = this.eased.map((v, i) => v + (this.pointer[i] - v) * 0.06);
    gl.uniform1f(this.uniforms.time, this.calm ? 0 : elapsed);
    gl.uniform1f(this.uniforms.reveal, this.calm ? 1 : Math.min(1, elapsed / 1.8));
    gl.uniform2f(this.uniforms.pointer, this.calm ? 0 : this.eased[0], this.calm ? 0 : this.eased[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  start() {
    if (this.running) return;
    this.running = true;
    if (!this.startedAt) this.startedAt = performance.now();
    this._paint();
    const tick = (now) => {
      if (!this.running) return;
      if (now - this.lastDraw >= FRAME_MS - 4) {
        this.lastDraw = now;
        this._draw(now);
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}
