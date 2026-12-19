// Unit tests for the hero's 3D math. Run from the repo root: node --test frontend/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { GEO, ROLL, SWAY, torusPoint, ringPoint, rotate, project, extents, fitUnit, migratePoint, provenShare, angleDelta, easeInOut } from '../assets/js/twin-scene.js';

const TAU = Math.PI * 2;
const len = (p) => Math.hypot(p[0], p[1], p[2]);

test('rotate keeps lengths and is identity at zero angles', () => {
  const p = [0.3, -1.2, 0.7];
  for (const [y, x] of [[0.4, 0.2], [2.1, -0.6], [-1, 1]]) assert.ok(Math.abs(len(rotate(p, y, x)) - len(p)) < 1e-12);
  assert.deepEqual(rotate(p, 0, 0, 0).map((v) => +v.toFixed(12)), p);
});

test('the two rings interlock without touching', () => {
  // Closest approach between the centre lines must exceed the tube diameter...
  let min = Infinity;
  for (let i = 0; i < 720; i++) for (let j = 0; j < 720; j++) {
    const a = ringPoint(0, TAU * i / 720), b = ringPoint(1, TAU * j / 720);
    min = Math.min(min, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  }
  assert.ok(min > 2 * GEO.r, `rings touch: ${min}`);
  // ...and each ring must pass through the other's hole (a chain link, not two loops side by side).
  const aCrossesB = ringPoint(0, 0); // where ring 0 meets ring 1's plane (y = 0)
  assert.ok(Math.hypot(aCrossesB[0] - GEO.d, aCrossesB[2]) < GEO.R - GEO.r);
  const bCrossesA = ringPoint(1, Math.PI); // where ring 1 meets ring 0's plane (z = 0)
  assert.ok(Math.hypot(bCrossesA[0] + GEO.d, bCrossesA[1]) < GEO.R - GEO.r);
});

test('torus points sit one tube radius from the centre line', () => {
  for (const ring of [0, 1]) for (let i = 0; i < 24; i++) {
    const th = TAU * i / 24, ph = i * 0.7;
    const p = torusPoint(ring, th, ph), c = ringPoint(ring, th);
    assert.ok(Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - GEO.r) < 1e-12);
  }
});

test('projection: origin maps to the centre, nearer points draw larger', () => {
  assert.deepEqual(project([0, 0, 0], 100, 50, 60), [50, 60, 1]);
  assert.ok(project([0, 0, 1], 100, 0, 0)[2] > project([0, 0, -1], 100, 0, 0)[2]);
  assert.ok(project([1, 1, 0], 100, 0, 0)[1] < 0, 'world up is screen up');
});

for (const [name, w, h] of [['desktop 1440x860 stage', 780, 440], ['laptop 1280x720 stage', 660, 330], ['phone 390 band', 390, 340]]) {
  test(`scene fits the ${name}`, () => {
    // the idle sway (0.38 +- 0.45 +- 0.1 yaw, 0.365 +- 0.1 +- 0.07 pitch) must stay inside SWAY
    assert.ok(0.38 - 0.55 >= SWAY.yaw[0] - 1e-9 && 0.38 + 0.55 <= SWAY.yaw[1] + 1e-9);
    assert.ok(0.365 - 0.17 >= SWAY.pitch[0] - 1e-9 && 0.365 + 0.17 <= SWAY.pitch[1] + 1e-9);
    const ext = extents(); const unit = fitUnit(w, h, ext);
    assert.ok(unit > 60, `rings too small: ${unit}`);
    const p = [0, 0, 0], q = [0, 0, 0], s = [0, 0, 0];
    for (let yi = 0; yi <= 20; yi++) for (let pi = 0; pi <= 8; pi++) {
      const yaw = SWAY.yaw[0] + (SWAY.yaw[1] - SWAY.yaw[0]) * yi / 20, pitch = SWAY.pitch[0] + (SWAY.pitch[1] - SWAY.pitch[0]) * pi / 8;
      for (const ring of [0, 1]) for (let i = 0; i < 90; i++) for (let j = 0; j < 4; j++) {
        torusPoint(ring, TAU * i / 90, TAU * j / 4, GEO, p); rotate(p, yaw, pitch, ROLL, q); project(q, unit, w / 2, h / 2, GEO.D, s);
        assert.ok(s[0] >= 0 && s[0] <= w && s[1] >= 0 && s[1] <= h, `${name}: dot off canvas at ${s}`);
      }
    }
  });
}

test('a verified skill travels from the claimed ring to the verified ring', () => {
  const a = migratePoint(1.1, -0.4, 0), b = migratePoint(1.1, -0.4, 1);
  assert.ok(len(a.map((v, i) => v - ringPoint(0, 1.1)[i])) < 1e-12);
  assert.ok(len(b.map((v, i) => v - ringPoint(1, -0.4)[i])) < 1e-12);
  assert.ok(migratePoint(1.1, -0.4, 0.5)[1] > (ringPoint(0, 1.1)[1] + ringPoint(1, -0.4)[1]) / 2, 'arc lifts mid-way');
  assert.equal(easeInOut(0), 0); assert.equal(easeInOut(1), 1); assert.ok(Math.abs(easeInOut(0.5) - 0.5) < 1e-12);
});

test('proven share and angle helpers', () => {
  assert.equal(provenShare([]), 0);
  assert.equal(provenShare([{ verified: true, conf: 80 }, { verified: false, conf: null }]), 0.4);
  assert.equal(provenShare([{ verified: true, conf: 140 }]), 1);
  assert.ok(Math.abs(angleDelta(0.1, TAU - 0.1) + 0.2) < 1e-12);
  assert.ok(Math.abs(angleDelta(TAU - 0.1, 0.1) - 0.2) < 1e-12);
});
