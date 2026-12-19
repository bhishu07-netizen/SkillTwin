// SkillTwin hero, drawn with Canvas 2D and a small hand-written 3D projection (no WebGL, no library).
// Two interlocking tori made of fine dots:
//   ring 0 (left)  = what you claim     -> hollow ink dots
//   ring 1 (right) = your verified twin -> solid cobalt dots (the proven share is drawn at full strength)
// Every claimed skill is a labelled node orbiting ring 0. When a skill is verified it travels along an arc
// onto ring 1 and orbits there, labelled with its confidence.

export const COLORS = { ink: '#111214', cobalt: '#2B3BFF', paper: '#EFEDE8', grey: '#8E8B84' };
const TAU = Math.PI * 2;

// World units: major radius R, tube radius r, ring centres at x = -d and x = +d, camera distance D.
export const GEO = Object.freeze({ R: 1, r: 0.12, d: 0.56, D: 7 });
// Fixed roll so the right ring is never seen exactly edge-on while the scene sways around Y.
export const ROLL = -0.22;
// Idle sway and pointer parallax stay inside these ranges (dragging can go further).
export const SWAY = Object.freeze({ yaw: [-0.2, 0.95], pitch: [0.18, 0.55] });

/* --------------------------------------------------------------------- pure math (unit-tested in node) */

// Point on a torus. ring 0 lies in the XY plane (axis Z), ring 1 in the XZ plane (axis Y), so they interlock.
export function torusPoint(ring, theta, phi, g = GEO, out = [0, 0, 0]) {
  const k = g.R + g.r * Math.cos(phi);
  const w = g.r * Math.sin(phi);
  if (ring === 0) { out[0] = -g.d + k * Math.cos(theta); out[1] = k * Math.sin(theta); out[2] = w; }
  else { out[0] = g.d + k * Math.cos(theta); out[1] = w; out[2] = k * Math.sin(theta); }
  return out;
}
// Point on a ring's centre line (where skill nodes travel).
export function ringPoint(ring, theta, g = GEO, out = [0, 0, 0]) {
  if (ring === 0) { out[0] = -g.d + g.R * Math.cos(theta); out[1] = g.R * Math.sin(theta); out[2] = 0; }
  else { out[0] = g.d + g.R * Math.cos(theta); out[1] = 0; out[2] = g.R * Math.sin(theta); }
  return out;
}
// Roll about Z, then yaw about Y, then pitch about X. Rotations keep lengths.
export function rotate(p, yaw, pitch, roll = ROLL, out = [0, 0, 0]) {
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const x0 = p[0] * cr - p[1] * sr, y0 = p[0] * sr + p[1] * cr, z0 = p[2];
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const x1 = x0 * cy + z0 * sy, z1 = -x0 * sy + z0 * cy;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  out[0] = x1; out[1] = y0 * cp - z1 * sp; out[2] = y0 * sp + z1 * cp;
  return out;
}
// Perspective with the camera on +Z looking at the origin. Returns [screenX, screenY, scale]; nearer = larger scale.
export function project(p, unit, cx, cy, D = GEO.D, out = [0, 0, 0]) {
  const s = D / (D - p[2]);
  out[0] = cx + p[0] * unit * s; out[1] = cy - p[1] * unit * s; out[2] = s;
  return out;
}
// Largest projected |x| and |y| (in world units, before `unit`) over the yaw/pitch range the scene can reach
// without dragging. Used to fit the rings into any canvas size.
export function extents(yawRange = SWAY.yaw, pitchRange = SWAY.pitch, g = GEO) {
  let mx = 0, my = 0; const p = [0, 0, 0], q = [0, 0, 0], s = [0, 0, 0];
  for (let yi = 0; yi <= 16; yi++) {
    const yaw = yawRange[0] + (yawRange[1] - yawRange[0]) * yi / 16;
    for (let pi = 0; pi <= 6; pi++) {
      const pitch = pitchRange[0] + (pitchRange[1] - pitchRange[0]) * pi / 6;
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 72; i++) for (let j = 0; j < 4; j++) {
        torusPoint(ring, TAU * i / 72, TAU * j / 4, g, p); rotate(p, yaw, pitch, ROLL, q); project(q, 1, 0, 0, g.D, s);
        mx = Math.max(mx, Math.abs(s[0])); my = Math.max(my, Math.abs(s[1]));
      }
    }
  }
  return { x: mx, y: my };
}
// Pixel size of one world unit so the whole scene (plus label room) fits a w x h box.
export function fitUnit(w, h, ext) {
  const padX = Math.min(90, Math.max(28, w * 0.09)), padY = Math.min(30, Math.max(14, h * 0.045));
  return Math.max(10, Math.min((w / 2 - padX) / ext.x, (h / 2 - padY) / ext.y));
}
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// Shortest signed angle from a to b.
export const angleDelta = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
// Where a skill node sits while travelling from ring 0 (e = 0) to ring 1 (e = 1): a straight blend lifted into an arc.
export function migratePoint(aClaimed, aVerified, e, g = GEO, out = [0, 0, 0]) {
  const a = ringPoint(0, aClaimed, g), b = ringPoint(1, aVerified, g), lift = Math.sin(Math.PI * e);
  out[0] = a[0] + (b[0] - a[0]) * e;
  out[1] = a[1] + (b[1] - a[1]) * e + lift * 0.62;
  out[2] = a[2] + (b[2] - a[2]) * e + lift * 0.35;
  return out;
}
// Share of the twin that is proven: each verified skill adds its confidence (0..100) out of 100 per claimed skill.
export function provenShare(skills) {
  if (!skills.length) return 0;
  let sum = 0; for (const s of skills) if (s.verified) sum += Math.max(0, Math.min(100, s.conf ?? 100));
  return sum / (100 * skills.length);
}

/* --------------------------------------------------------------------- renderer */

const NB = 10; // depth buckets, drawn back to front
const EXT = extents();

export class TwinScene {
  constructor(canvas, { reduced = false } = {}) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.c = canvas; this.ctx = ctx; this.reduced = reduced;
    this.w = 0; this.h = 0; this.dpr = 1; this.unit = 100;
    this.t = 0; this.last = 0; this.running = false; this.onscreen = true; this.queued = false;
    this.nodes = new Map(); this.order = 0;
    this.share = 0; this.shareShown = 0; this.pulseV = 0;
    this.dragYaw = 0; this.dragPitch = 0; this.velYaw = 0; this.drag = null;
    this.ptr = { tx: 0, ty: 0, x: 0, y: 0 };
    this.buildDots();
    this.resize();
    new ResizeObserver(() => { this.resize(); this.kick(); }).observe(canvas);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => { this.onscreen = es[es.length - 1].isIntersecting; this.kick(); }).observe(canvas);
    }
    document.addEventListener('visibilitychange', () => this.kick());
    this.bindPointer();
    if (document.fonts?.ready) document.fonts.ready.then(() => this.kick());
    this.kick();
  }

  buildDots() {
    // Dots run along helices round each tube, which reads as a fine woven rope at any size.
    const small = Math.min(innerWidth, innerHeight) < 600;
    const nT = small ? 150 : 210, nP = 4, twist = 7;
    const n = nT * nP * 2;
    this.dots = { n, ring: new Uint8Array(n), u: new Float32Array(n), pos: new Float32Array(n * 3) };
    const p = [0, 0, 0]; let k = 0;
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < nT; i++) for (let j = 0; j < nP; j++) {
      const theta = TAU * i / nT, phi = TAU * j / nP + theta * twist;
      torusPoint(ring, theta, phi, GEO, p);
      this.dots.ring[k] = ring; this.dots.u[k] = i / nT;
      this.dots.pos[k * 3] = p[0]; this.dots.pos[k * 3 + 1] = p[1]; this.dots.pos[k * 3 + 2] = p[2];
      k++;
    }
  }

  resize() {
    const r = this.c.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.c.width = Math.round(this.w * this.dpr); this.c.height = Math.round(this.h * this.dpr);
    this.unit = fitUnit(this.w, this.h, EXT);
  }

  bindPointer() {
    const c = this.c;
    c.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, yaw: this.dragYaw, pitch: this.dragPitch, lx: e.clientX, lt: performance.now() };
      this.velYaw = 0; c.setPointerCapture?.(e.pointerId); c.classList.add('grab');
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const d = this.drag, now = performance.now();
      this.dragYaw = d.yaw + (e.clientX - d.x) * 0.009;
      this.dragPitch = Math.max(-0.5, Math.min(0.5, d.pitch + (e.clientY - d.y) * 0.006));
      const dt = Math.max(1, now - d.lt); this.velYaw = ((e.clientX - d.lx) * 0.009) / (dt / 1000); d.lx = e.clientX; d.lt = now;
      if (this.reduced) this.kick();
    });
    const end = () => { if (!this.drag) return; this.drag = null; c.classList.remove('grab'); if (this.reduced) this.velYaw = 0; this.kick(); };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end); c.addEventListener('lostpointercapture', end);
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.reduced) return;
      this.ptr.tx = (e.clientX / innerWidth) * 2 - 1; this.ptr.ty = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
  }

  /* state in */
  setSkills(list) {
    const seen = new Set();
    for (const s of list) {
      seen.add(s.id);
      let n = this.nodes.get(s.id);
      if (!n) {
        n = { id: s.id, order: this.order++, label: s.label, conf: s.conf, target: s.verified ? 1 : 0, tv: s.verified ? 1 : 0, alpha: 0, gone: false, aA: null, aB: null, trail: [] };
        this.nodes.set(s.id, n);
      }
      n.label = s.label; n.conf = s.conf; n.gone = false;
      const target = s.verified ? 1 : 0;
      if (target !== n.target) { n.target = target; if (this.reduced) n.tv = target; }
    }
    for (const n of this.nodes.values()) if (!seen.has(n.id)) n.gone = true;
    this.share = provenShare(list);
    if (this.reduced) { for (const n of this.nodes.values()) n.alpha = n.gone ? 0 : 1; this.shareShown = this.share; }
    this.kick();
  }
  pulse() { if (!this.reduced) { this.pulseV = 1; this.kick(); } }

  /* loop */
  shouldRun() { return !this.reduced && this.onscreen && !document.hidden; }
  kick() {
    if (this.shouldRun()) {
      if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame((t) => this.loop(t)); }
    } else if (!this.queued) {
      this.queued = true; requestAnimationFrame(() => { this.queued = false; this.step(0); this.draw(); });
    }
  }
  loop(now) {
    if (!this.shouldRun()) { this.running = false; return; }
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    this.step(dt); this.draw();
    requestAnimationFrame((t) => this.loop(t));
  }

  step(dt) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 4);
    if (!this.drag && dt) { this.dragYaw += this.velYaw * dt; this.velYaw *= Math.exp(-dt * 2.6); }
    this.ptr.x += (this.ptr.tx - this.ptr.x) * (1 - Math.exp(-dt * 2.5));
    this.ptr.y += (this.ptr.ty - this.ptr.y) * (1 - Math.exp(-dt * 2.5));
    this.shareShown += (this.share - this.shareShown) * (1 - Math.exp(-dt * 2.2));
    this.pulseV *= Math.exp(-dt * 1.8);
    // Target angles: nodes spread evenly round their ring, in the order they were added.
    const live = [...this.nodes.values()].filter((n) => !n.gone).sort((a, b) => a.order - b.order);
    const onA = live.filter((n) => n.target === 0), onB = live.filter((n) => n.target === 1);
    onA.forEach((n, i) => { n.goalA = 0.35 + TAU * i / Math.max(1, onA.length); });
    onB.forEach((n, i) => { n.goalB = -0.6 + TAU * i / Math.max(1, onB.length); });
    for (const n of this.nodes.values()) {
      if (n.goalA == null) n.goalA = n.aA ?? 0.35;
      if (n.goalB == null) n.goalB = n.aB ?? -0.6;
      if (n.aA == null) n.aA = n.goalA; if (n.aB == null) n.aB = n.goalB;
      if (this.reduced) { n.aA = n.goalA; n.aB = n.goalB; continue; }
      n.aA += angleDelta(n.aA, n.goalA) * k; n.aB += angleDelta(n.aB, n.goalB) * k;
      n.alpha += ((n.gone ? 0 : 1) - n.alpha) * k;
      const dir = Math.sign(n.target - n.tv);
      if (dir) n.tv = Math.max(0, Math.min(1, n.tv + dir * dt / 1.7));
    }
    for (const n of [...this.nodes.values()]) if (n.gone && n.alpha < 0.02) this.nodes.delete(n.id);
  }

  draw() {
    const { ctx, w, h, dpr, unit } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const motion = this.reduced ? 0 : 1;
    const yaw = 0.38 + motion * 0.45 * Math.sin(this.t * 0.11) + this.dragYaw + this.ptr.x * 0.1;
    const pitch = 0.365 + motion * 0.1 * Math.sin(this.t * 0.083 + 1.3) + this.dragPitch + this.ptr.y * 0.07;
    const spinA = motion * this.t * 0.06, spinB = -motion * this.t * 0.045;
    const cx = w / 2, cy = h / 2;
    const zMax = GEO.R + GEO.d + GEO.r;
    const base = Math.max(0.9, unit * 0.0102);
    const pulse = this.pulseV;

    // --- dots
    const paths = new Array(NB * 3);
    for (let i = 0; i < paths.length; i++) paths[i] = null;
    const D = this.dots, p = [0, 0, 0], q = [0, 0, 0], s = [0, 0, 0];
    const share = this.shareShown;
    for (let i = 0; i < D.n; i++) {
      const ring = D.ring[i];
      // Spin each ring along its own circle by turning the source point about the ring centre.
      const spin = ring === 0 ? spinA : spinB;
      const x = D.pos[i * 3], y = D.pos[i * 3 + 1], z = D.pos[i * 3 + 2];
      const c = Math.cos(spin), sn = Math.sin(spin);
      if (ring === 0) { const lx = x + GEO.d; p[0] = -GEO.d + lx * c - y * sn; p[1] = lx * sn + y * c; p[2] = z; }
      else { const lx = x - GEO.d; p[0] = GEO.d + lx * c - z * sn; p[1] = y; p[2] = lx * sn + z * c; }
      rotate(p, yaw, pitch, ROLL, q); project(q, unit, cx, cy, GEO.D, s);
      const depth = Math.max(0, Math.min(0.999, (q[2] / zMax + 1) / 2));
      const b = Math.floor(depth * NB);
      let kind = 0;
      if (ring === 1) kind = D.u[i] < share ? 1 : 2;
      const idx = b * 3 + kind;
      const path = paths[idx] || (paths[idx] = new Path2D());
      let rad = base * s[2] * (0.62 + 0.62 * depth);
      if (kind === 0) rad *= 1.12; else if (kind === 1) rad *= 1 + pulse * 0.5; else rad *= 0.82;
      path.moveTo(s[0] + rad, s[1]); path.arc(s[0], s[1], rad, 0, TAU);
    }

    // --- nodes (projected now, drawn interleaved with the dot buckets)
    const nodes = [];
    const cA = project(rotate([-GEO.d, 0, 0], yaw, pitch), unit, cx, cy), cB = project(rotate([GEO.d, 0, 0], yaw, pitch), unit, cx, cy);
    for (const n of this.nodes.values()) {
      if (n.alpha < 0.01) continue;
      const e = easeInOut(n.tv);
      migratePoint(n.aA + spinA, n.aB + spinB, e, GEO, p);
      rotate(p, yaw, pitch, ROLL, q); project(q, unit, cx, cy, GEO.D, s);
      const depth = Math.max(0, Math.min(1, (q[2] / zMax + 1) / 2));
      // Ring centre on screen (blended while travelling), so labels sit on the outside of their ring.
      const rcx = cA[0] + (cB[0] - cA[0]) * e, rcy = cA[1] + (cB[1] - cA[1]) * e;
      if (!this.reduced) {
        if (n.tv > 0 && n.tv < 1) { n.trail.push([s[0], s[1]]); if (n.trail.length > 26) n.trail.shift(); }
        else if (n.trail.length) n.trail.splice(0, 2);
      }
      nodes.push({ n, e, x: s[0], y: s[1], sc: s[2], depth, rcx, rcy });
    }
    nodes.sort((a, b) => a.depth - b.depth);

    const drawBucket = (b) => {
      const a = 0.1 + 0.9 * Math.pow((b + 0.5) / NB, 1.35);
      const p0 = paths[b * 3], p1 = paths[b * 3 + 1], p2 = paths[b * 3 + 2];
      if (p2) { ctx.globalAlpha = a * (0.26 + pulse * 0.2); ctx.fillStyle = COLORS.cobalt; ctx.fill(p2); }
      if (p1) { ctx.globalAlpha = Math.min(1, a * (1 + pulse * 0.3)); ctx.fillStyle = COLORS.cobalt; ctx.fill(p1); }
      if (p0) { ctx.globalAlpha = a * 0.9; ctx.strokeStyle = COLORS.ink; ctx.lineWidth = 0.85; ctx.stroke(p0); }
    };
    let ni = 0;
    for (let b = 0; b < NB; b++) {
      drawBucket(b);
      const lim = (b + 1) / NB;
      while (ni < nodes.length && nodes[ni].depth <= lim) this.drawNode(nodes[ni++]);
    }
    while (ni < nodes.length) this.drawNode(nodes[ni++]);

    // --- labels, front first so nearer skills win when two would overlap
    ctx.globalAlpha = 1;
    const fs = Math.max(9.5, Math.min(11.5, unit * 0.07));
    ctx.font = `500 ${fs}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0.06em';
    const placed = [];
    for (let i = nodes.length - 1; i >= 0; i--) this.drawLabel(nodes[i], fs, placed);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    // --- ring captions under each ring
    this.drawCaption(-GEO.d, yaw, pitch, `Claimed \u00b7 ${[...this.nodes.values()].filter((n) => !n.gone).length}`, COLORS.grey, fs);
    this.drawCaption(GEO.d, yaw, pitch, `Verified \u00b7 ${Math.round(this.shareShown * 100)}%`, COLORS.cobalt, fs);
    ctx.globalAlpha = 1;
  }

  drawNode({ n, e, x, y, sc, depth }) {
    const ctx = this.ctx;
    const a = n.alpha * (0.45 + 0.55 * depth);
    if (n.trail.length > 1) {
      for (let i = 0; i < n.trail.length; i++) {
        const [tx, ty] = n.trail[i];
        ctx.globalAlpha = a * (i / n.trail.length) * 0.7; ctx.fillStyle = COLORS.cobalt;
        ctx.beginPath(); ctx.arc(tx, ty, 1 + 1.6 * (i / n.trail.length), 0, TAU); ctx.fill();
      }
    }
    const r = Math.max(3, this.unit * 0.03) * sc;
    ctx.globalAlpha = a;
    ctx.beginPath(); ctx.arc(x, y, r + 2.2, 0, TAU); ctx.fillStyle = COLORS.paper; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    if (e < 0.5) { ctx.fillStyle = COLORS.paper; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = COLORS.ink; ctx.stroke(); }
    else { ctx.fillStyle = COLORS.cobalt; ctx.fill(); }
  }

  drawLabel({ n, e, x, y, sc, depth, rcx, rcy }, fs, placed) {
    const ctx = this.ctx;
    let dx = x - rcx, dy = y - rcy; const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    const verified = e >= 0.5;
    const text = (verified && n.conf != null ? `${n.label} ${Math.round(n.conf)}` : n.label).toUpperCase();
    const tw = ctx.measureText(text).width;
    const gap = Math.max(10, this.unit * 0.075) * sc;
    let side = dx >= 0 ? 1 : -1;
    let lx = x + dx * gap + side * 4, ly = y + dy * gap;
    // Keep the label inside the canvas: flip sides near an edge, then clamp.
    if (side > 0 && lx + tw > this.w - 6) { side = -1; lx = x - gap - 4; }
    if (side < 0 && lx - tw < 6) { side = 1; lx = x + gap + 4; }
    lx = Math.max(side > 0 ? 6 : tw + 6, Math.min(side > 0 ? this.w - tw - 6 : this.w - 6, lx));
    ly = Math.max(fs, Math.min(this.h - fs, ly));
    const box = side > 0 ? [lx - 3, ly - fs * 0.7, lx + tw + 3, ly + fs * 0.7] : [lx - tw - 3, ly - fs * 0.7, lx + 3, ly + fs * 0.7];
    for (const o of placed) if (box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1]) return;
    placed.push(box);
    const a = n.alpha * (0.35 + 0.65 * depth);
    ctx.globalAlpha = a * 0.55; ctx.strokeStyle = verified ? COLORS.cobalt : COLORS.ink; ctx.lineWidth = 0.75;
    ctx.beginPath(); ctx.moveTo(x + dx * (gap * 0.45), y + dy * (gap * 0.45)); ctx.lineTo(side > 0 ? lx - 3 : lx + 3, ly); ctx.stroke();
    ctx.globalAlpha = a; ctx.fillStyle = verified ? COLORS.cobalt : COLORS.ink;
    ctx.textAlign = side > 0 ? 'left' : 'right';
    ctx.fillText(text, lx, ly);
  }

  drawCaption(xCentre, yaw, pitch, text, color, fs) {
    const ctx = this.ctx;
    // Lowest point of the ring on screen, sampled round its outer edge.
    let maxY = -Infinity; const p = [0, 0, 0], q = [0, 0, 0], s = [0, 0, 0];
    const ring = xCentre < 0 ? 0 : 1;
    for (let i = 0; i < 48; i++) {
      torusPoint(ring, TAU * i / 48, 0, GEO, p); rotate(p, yaw, pitch, ROLL, q); project(q, this.unit, this.w / 2, this.h / 2, GEO.D, s);
      maxY = Math.max(maxY, s[1]);
    }
    const c = project(rotate([xCentre, 0, 0], yaw, pitch), this.unit, this.w / 2, this.h / 2);
    const y = Math.min(this.h - fs * 0.8, maxY + fs * 1.8);
    ctx.globalAlpha = 0.9; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `500 ${fs - 0.5}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0.14em';
    ctx.fillText(text.toUpperCase(), c[0], y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
}
