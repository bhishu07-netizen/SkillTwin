// Tiny full-screen fragment shader runner (no library). Renders at a reduced
// internal resolution for speed on phones and pauses when the tab is hidden.
export class ShaderCanvas {
  constructor(canvas, frag, { scale = 0.6, maxDpr = 1.5, uniforms = {}, alpha = false } = {}) {
    this.c = canvas; this.scale = scale; this.maxDpr = maxDpr; this.u = uniforms; this.t0 = performance.now(); this.time = 0; this.speed = 1;
    const gl = canvas.getContext('webgl', { antialias: false, alpha, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, 'precision highp float;\n' + frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog); this.prog = prog;
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.loc = {}; ['uTime', 'uRes'].concat(Object.keys(uniforms)).forEach((k) => { this.loc[k] = gl.getUniformLocation(prog, k); });
    this.resize(); new ResizeObserver(() => this.resize()).observe(canvas);
    this.last = performance.now();
    const loop = () => { requestAnimationFrame(loop); if (document.hidden) { this.last = performance.now(); return; } this.frame(); };
    requestAnimationFrame(loop);
  }
  resize() {
    const r = this.c.getBoundingClientRect(); const d = Math.min(devicePixelRatio || 1, this.maxDpr) * this.scale;
    this.c.width = Math.max(2, Math.round(r.width * d)); this.c.height = Math.max(2, Math.round(r.height * d));
    this.gl.viewport(0, 0, this.c.width, this.c.height);
  }
  set(name, v) { this.u[name] = v; }
  frame() {
    const now = performance.now(); const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.time += dt * this.speed;
    const gl = this.gl; gl.uniform1f(this.loc.uTime, this.time); gl.uniform2f(this.loc.uRes, this.c.width, this.c.height);
    for (const [k, v] of Object.entries(this.u)) {
      const l = this.loc[k]; if (!l) continue;
      if (typeof v === 'number') gl.uniform1f(l, v); else if (v.length === 2) gl.uniform2f(l, v[0], v[1]); else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]); else if (v.length === 4) gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
