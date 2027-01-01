// Close-up minigames. game.js hands over its renderer helpers and room models.
// Coordinates called "view" are screen units: 0,0 is the middle of the close-up, about 9.6 tall.
window.makeMinis = K => {
'use strict';
const { THREE, ball: rawBall, mesh, lit, group, glow, paint, texMat, clamp, lerp, tone, hiss, SFX, room } = K;
const scene = new THREE.Scene(), TILT = 22 * Math.PI / 180;
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 100);
const dir = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)), U = new THREE.Vector3(0, Math.cos(TILT), -Math.sin(TILT));
cam.position.copy(dir).multiplyScalar(50); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
const hemi = new THREE.HemisphereLight(0xfffaf0, 0xe6cdb8, 2.35), sun = new THREE.DirectionalLight(0xfff0d8, 1.75);
sun.position.set(-7, 18, 12); sun.castShadow = true; sun.shadow.mapSize.set(K.touch ? 1024 : 2048, K.touch ? 1024 : 2048); sun.shadow.bias = -.0008; sun.shadow.normalBias = .04;
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 }); scene.add(hemi, sun);

const tmp = new THREE.Vector3();
const V = (o, x = 0, y = 0, z = 0) => { o.updateWorldMatrix(true, false); tmp.set(x, y, z).applyMatrix4(o.matrixWorld); return { x: tmp.x, y: tmp.dot(U) }; };
const at = (x, y, z) => new THREE.Vector3(x, (y + z * Math.sin(TILT)) / Math.cos(TILT), z);   // view point, at a given depth
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* ───────────── Soft shapes: everything here has rounded edges ───────────── */
function roundGeo(w, h, d, r) {
  r = Math.min(r, Math.min(w, h, d) * .48); const n = 5, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, q = g.attributes.normal, half = .5 / n, a = new THREE.Vector3(), b = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); a.set(x - Math.sign(x) * half, y - Math.sign(y) * half, z - Math.sign(z) * half).normalize(); p.setXYZ(i, b.x * Math.sign(x) + a.x * r, b.y * Math.sign(y) + a.y * r, b.z * Math.sign(z) + a.z * r); q.setXYZ(i, a.x, a.y, a.z); }
  return g;
}
const box = (w, h, d, c, x, y, z, p, r = .16) => mesh(roundGeo(w, h, d, r), c, x, y + h / 2, z, p);
function cyl(r, h, c, x, y, z, p, r2 = r, n = 28) { const b = Math.min(.12, h * .3, Math.min(r, r2) * .3), P = [[.001, -h / 2], [r - b, -h / 2], [r - b * .3, -h / 2 + b * .3], [r, -h / 2 + b], [r2, h / 2 - b], [r2 - b * .3, h / 2 - b * .3], [r2 - b, h / 2], [.001, h / 2]].map(q => new THREE.Vector2(q[0], q[1])); return mesh(new THREE.LatheGeometry(P, n), c, x, y + h / 2, z, p); }
const disc = (r, h, c, x, y, z, p) => { const m = cyl(r, h, c, x, 0, z, p); m.position.y = y; m.rotation.x = Math.PI / 2; return m; };     // a cylinder facing us
const lathe = (pts, c, x, y, z, p) => mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))).getPoints(26), 30), c, x, y, z, p);
const ball = (r, c, x, y, z, p, sx = 1, sy = 1, sz = 1) => { const m = mesh(new THREE.SphereGeometry(r, 22, 16), c, x, y, z, p); m.scale.set(sx, sy, sz); return m; };
const ring = (r, t, c, x, y, z, p, arc = 6.2832) => mesh(new THREE.TorusGeometry(r, t, 8, 28, arc), c, x, y, z, p);
const plate = (t, w, h, x, y, z, p, clear) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, alphaTest: clear ? .5 : 0 })); m.position.set(x, y, z); if (clear) m.layers.set(1); p.add(m); return m; };
const face = (t, w, h, x, y, z, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), texMat(t)); m.position.set(x, y, z); m.receiveShadow = true; p.add(m); return m; };

// Shading for the close-ups: more light steps, with each edge dithered pixel by pixel, a lit rim and a small shine.
const ramp = new THREE.DataTexture(new Uint8Array([128, 128, 150, 178, 206, 230, 248, 255]), 8, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const softMats = new Map();
function soften(m) {
  if (softMats.has(m)) return softMats.get(m); const n = m.clone(); n.gradientMap = ramp; softMats.set(m, n);
  n.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <gradientmap_pars_fragment>', `
      uniform sampler2D gradientMap;
      float by(vec2 p){p=mod(floor(p),4.);vec2 a=mod(p,2.),b=floor(p/2.);float q=2.*a.x+3.*a.y-4.*a.x*a.y,r=2.*b.x+3.*b.y-4.*b.x*b.y;return (4.*q+r+.5)/16.;}
      vec3 getGradientIrradiance(vec3 n,vec3 l){float d=dot(n,l)*.5+.5+(by(gl_FragCoord.xy)-.5)*.085;return vec3(texture2D(gradientMap,vec2(clamp(d,.01,.99),0.)).r);}`)
      .replace('#include <opaque_fragment>', `
      float rm=1.-abs(normal.z); if(normal.y>.15&&rm>.66+by(gl_FragCoord.xy)*.12) outgoingLight*=1.13;
      float sh=dot(normal,normalize(vec3(-.5,.66,.56))); if(sh>.962+by(gl_FragCoord.xy)*.022) outgoingLight=mix(outgoingLight,vec3(1.),.42);
      #include <opaque_fragment>`);
  };
  return n;
}
const softenAll = g => g.traverse(o => { if (o.isMesh && o.material.isMeshToonMaterial) o.material = soften(o.material); });

/* ───────────── Backdrops, painted pixel by pixel ───────────── */
let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
const tile = (w, h, fn) => { const t = paint(w, h, fn); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const D = 30, FY = -3;                                   // texels per unit, and the height of the surface
const leaf = (r, x, y, c, s) => { r(c, x + 3, y, 2, 2); r(c, x + 1, y + 2, 6, 2); r(c, x, y + 4, 8, 3); r(c, x + 2, y + 7, 4, 2); r(s, x + 3, y + 3, 2, 8); r(s, x + 5, y + 5, 2, 2); };
const walls = {
  bed: tile(120, 120, r => { r('#5f9c9b', 0, 0, 120, 120); for (let i = 0; i < 90; i++) r('#669f9d', rnd() * 118, rnd() * 118, 2, 2); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = i * 30 + (j % 2) * 15 + 4, y = j * 30 + 8; leaf(r, x % 120, y, '#7bb3ac', '#538e8e'); r('#8fc0b4', x % 120 + 1, y + 4, 2, 2); r('#f3d9a4', (x + 17) % 120, y + 14, 2, 2); } }),
  warm: tile(60, 90, r => { r('#f9e7cc', 0, 0, 60, 90); r('#f4d9b8', 0, 0, 24, 90); r('#fdf0da', 24, 0, 2, 90); r('#efcfa8', 58, 0, 2, 90); for (const [x, y] of [[41, 14], [41, 59], [11, 36], [11, 81]]) { r('#eeb79c', x - 2, y, 6, 2); r('#eeb79c', x, y - 2, 2, 6); r('#fbe3a9', x, y, 2, 2); r('#c9cfa0', x, y + 4, 2, 3); } }),
  kit: tile(144, 96, r => { r('#ecd8bc', 0, 0, 144, 96); for (let j = 0; j < 4; j++) for (let i = -1; i < 4; i++) { const x = i * 48 + (j % 2) * 24, y = j * 24, k = (i * 5 + j * 3 + 20) % 9, c = k === 0 ? ['#cfe5da', '#dcefe5', '#b9d5c9'] : k === 4 ? ['#f7dccb', '#fce9dc', '#e7c3ae'] : ['#fcf3e1', '#fffaf0', '#f0dfc4']; r(c[0], x, y, 46, 22); r(c[1], x, y, 46, 2); r(c[1], x, y, 2, 22); r(c[2], x, y + 20, 46, 2); r(c[2], x + 44, y, 2, 22); r('#ffffff', x + 5, y + 5, 8, 2); r('#ffffff', x + 5, y + 7, 2, 2); } })
};
const grain = (base, dark, light, plank) => tile(240, 120, r => { r(base, 0, 0, 240, 120); for (let j = 0; j < 4; j++) { const y = j * 30; if (plank) { r(dark, 0, y + 28, 240, 2); r(light, 0, y, 240, 2); r(dark, (j * 97 + 40) % 236, y, 2, 30); } for (let k = 0; k < 8; k++) { const x = rnd() * 200, w = 14 + rnd() * 34, yy = y + 4 + rnd() * 20 | 0; r(dark, x, yy, w, 1); r(light, x + 4, yy + 2, w * .6, 1); } if (j % 2) { const x = 40 + rnd() * 140 | 0; r(dark, x, y + 11, 10, 1); r(dark, x - 2, y + 12, 2, 4); r(dark, x + 10, y + 12, 2, 4); r(dark, x, y + 16, 10, 1); r(dark, x + 3, y + 13, 4, 2); } } });
const tops = {
  desk: grain('#dfae80', '#d09c6e', '#ebc197'), wood: grain('#e0b184', '#c99565', '#efc89f', 1),
  cream: tile(90, 90, r => { r('#fbf0dc', 0, 0, 90, 90); for (let i = 0; i < 46; i++) r(['#f0dcbe', '#ffffff', '#f3d3c0', '#d9e6d8'][i % 4], rnd() * 86, rnd() * 86, 2 + i % 2, 2); }),
  kit: tile(180, 180, r => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const k = (i + j) % 2, x = i * 90, y = j * 90; r(k ? '#fbeed4' : '#93c4b8', x, y, 90, 90); r(k ? '#ecd8b6' : '#7fb2a6', x, y + 87, 90, 3); r(k ? '#ecd8b6' : '#7fb2a6', x + 87, y, 3, 90); r(k ? '#fffaf0' : '#abd5ca', x + 6, y + 6, 20, 2); r(k ? '#fffaf0' : '#abd5ca', x + 6, y + 8, 2, 8); } }),
  rug: tile(120, 120, r => { r('#f0a78f', 0, 0, 120, 120); for (let y = 0; y < 120; y += 4) for (let x = (y / 4 % 2) * 4; x < 120; x += 8) r('#eb9c84', x, y, 4, 2); for (let i = 0; i < 4; i++) { const x = (i % 2) * 60 + 24, y = (i >> 1) * 60 + 22; for (let k = 0; k < 8; k++) { r('#fde8c8', x + 8 - k, y + k, 2 * k + 2, 1); r('#fde8c8', x + 8 - k, y + 16 - k, 2 * k + 2, 1); } r('#d9775f', x + 6, y + 6, 6, 5); } })
};
const fadeT = tile(64, 16, r => { const m = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; for (let y = 0; y < 16; y++) for (let x = 0; x < 64; x++) if (m[(y % 4) * 4 + x % 4] < y * 1.0 - 1) r('#a97c74', x, y, 1, 1); });
function backdrop(g, w, s, trim) {
  const plane = (t, a, b, m) => { const p = new THREE.PlaneGeometry(a, b), uv = p.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * a * D / t.image.width, uv.getY(i) * b * D / t.image.height); const q = new THREE.Mesh(p, m || texMat(t)); q.receiveShadow = !m; g.add(q); return q; };
  plane(walls[w], 36, 24).position.set(0, FY + 12, -4); const f = plane(tops[s], 36, 24); f.rotation.x = -Math.PI / 2; f.position.set(0, FY, 8);
  const h = trim ? 1.5 : .34; box(36, h, .3, trim ? 0xfff3df : s === 'cream' ? 0xf3dfc0 : 0xf7e3c4, 0, FY, -3.85, g, .1); if (trim) box(36, .18, .42, 0xffffff, 0, FY + h, -3.8, g, .08);
  const sh = plane(fadeT, 36, .55, new THREE.MeshBasicMaterial({ map: fadeT, transparent: true, opacity: .3, alphaTest: .1, depthWrite: false })); sh.layers.set(1); sh.position.set(0, FY + h + (trim ? .42 : .26), -3.9);
}
// Small set dressing
const mug = (x, z, c, g) => { const m = group(x, FY, z, g); cyl(.52, 1.05, c, 0, 0, 0, m, .56); cyl(.44, .06, 0x8a5638, 0, 1, 0, m); ring(.3, .09, c, .6, .52, 0, m); box(.5, .16, .03, 0xfff6e6, 0, .4, .54, m); return m; };
const books = (x, z, g, a = .2) => { const c = [0x4f8aa0, 0xf2c27a, 0xe58a7a]; for (let i = 0; i < 3; i++) { const b = group(x, FY + i * .4, z, g); b.rotation.y = a - i * .16; box(2.3 - i * .2, .38, 1.5, c[i], 0, 0, 0, b, .1); box(2.2 - i * .2, .26, .1, 0xfff6e6, .04, .06, .72, b, .04); } };
const pot = (x, z, c, g, s = 1) => { const p = group(x, FY, z, g); p.scale.setScalar(s); cyl(.55, 1, c, 0, 0, 0, p, .72); cyl(.76, .24, c, 0, .84, 0, p); const G = [0x7cb36a, 0x93c47a, 0x64a062]; for (let i = 0; i < 13; i++) { const a = i * 2.4, k = i / 13, l = ball(.3, G[i % 3], Math.cos(a) * (.65 - k * .35), 1.2 + k * 1.15, Math.sin(a) * (.65 - k * .35), p, .75, 1.35, .5); l.rotation.set(Math.sin(a) * .5, 0, -Math.cos(a) * .7); } return p; };
const frame = (x, y, w, h, c, fn, g) => { box(w + .4, h + .4, .22, c, x, y - h / 2 - .2, -3.85, g, .1); face(paint(w * 26 | 0, h * 26 | 0, fn), w, h, x, y, -3.72, g); };
const hill = r => { r('#bfe3e0', 0, 0, 90, 90); r('#fff6dd', 34, 8, 12, 12); r('#a6cf9b', 0, 34, 90, 60); r('#8fc08c', 0, 44, 40, 60); r('#f7c9a8', 0, 26, 90, 3); };
const shelf = (x, y, g) => { box(5, .24, 1, 0xd39a6a, x, y, -3.4, g, .08);[[-1.8, 0xf2c27a, .9], [-.9, 0xe58a7a, .7], [0, 0x93c4b8, 1], [.95, 0xfff3df, .75], [1.8, 0xa5b98a, .9]].forEach(([a, c, h]) => { cyl(.34, h, c, x + a, y + .24, -3.4, g); cyl(.28, .18, 0xa86f4d, x + a, y + .24 + h, -3.4, g); }); };
const steam = (x, y) => { if (Math.random() < .1) spark(x, y, '#fffaf0', 1); };
const skyT = paint(180, 150, r => { ['#8fd0dc', '#9dd8de', '#ade0df', '#bfe8df', '#d2efdf'].forEach((c, i) => r(c, 0, i * 30, 180, 30)); for (const [x, y, s] of [[20, 34, 1], [104, 58, 1.3], [60, 104, .9]]) { r('#ffffff', x, y, 42 * s, 9); r('#ffffff', x + 7, y - 7, 25 * s, 8); r('#ffffff', x + 13, y - 12, 11 * s, 6); r('#e6f5f1', x, y + 7, 42 * s, 3); } });

const pix = (rows, col, bg, hi, lo) => paint(36, 36, r => { r(bg, 0, 0, 36, 36); r(hi, 0, 0, 36, 3); r(hi, 0, 0, 3, 36); r(lo, 0, 33, 36, 3); r(lo, 33, 0, 3, 36); const s = Math.min(24 / rows[0].length | 0, 22 / rows.length | 0), ox = (36 - rows[0].length * s) / 2 | 0, oy = (36 - rows.length * s) / 2 | 0; for (const [k, c] of [[2, lo], [0, col]]) rows.forEach((q, y) => [...q].forEach((v, x) => { if (v === '#') r(c, ox + x * s, oy + y * s + k, s, s); })); });

/* The paw */
const paw = group(0, 0, 0, scene), pawIn = group(0, 0, 0, paw); paw.quaternion.copy(cam.quaternion); pawIn.scale.setScalar(.9);
{ const G = 0xf6a24c, DK = 0xdf7f33, C = 0xfff4e2; const arm = group(0, 0, 0, pawIn); arm.rotation.z = .2;
  mesh(new THREE.CylinderGeometry(.66, 1.05, 12, 24, 40), G, 0, -6.6, -.2, arm);
  for (let i = 0; i < 6; i++) { const y = -1.9 - i * 1.05, k = .66 + (-y - .6) * .0325; const s = mesh(new THREE.CylinderGeometry(k + .015, k + .03, .32, 24, 1, true, -.95, 1.9), DK, 0, y, -.2, arm); }
  for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, y = -1 - i * .34, k = .64 + (-y) * .031, m = mesh(new THREE.ConeGeometry(.15, .42, 5), G, s * k, y, -.12, arm); m.rotation.z = -s * 2.45; }
  ball(.66, C, 0, -1.15, -.08, arm, 1.08, .55, .95); for (let i = 0; i < 7; i++) { const m = mesh(new THREE.ConeGeometry(.15, .42, 5), C, -.6 + i * .2, -1.5, .32 - Math.abs(i - 3) * .09, arm); m.rotation.z = Math.PI; }
  ball(.84, C, 0, -.55, 0, pawIn, 1.08, .92, .8); for (const [x, y, r] of [[-.62, -.04, .32], [-.22, .2, .35], [.22, .2, .35], [.62, -.04, .32]]) ball(r, C, x, y, .14, pawIn, 1, 1.12, .95);
  K.bake(paw); paw.traverse(o => { o.castShadow = false; o.receiveShadow = false; }); softenAll(paw); for (const x of [-.42, 0, .42]) { const m = box(.07, .34, .1, 0xe3bd9b, x, -.12, .46, pawIn, .03); m.castShadow = false; } }

/* ───────────── The minigames ─────────────
   build(g) returns { begin, step(dt, c), hint }. step returns true when the chore is done.
   hint() says where to put the paw now, and how: g is the gesture drawn on screen, say is the
   label beside it ("Verb|rest"), hi is the object that gets the golden outline. */
const list = {};
const game = (id, wall, top, build, trim) => list[id] = { wall, top, build, trim };
let S = null;
const bad = () => K.oops();                               // a wrong move: louder, then start over
const tick = (f = 700) => { SFX.paw(); tone(f, .08, 'triangle', .1); };
const spark = K.spark;

game('phone', 'warm', 'desk', g => {
  mug(-4.6, -1, 0x7fb8b0, g); pot(4.7, -2, 0xe58a7a, g); books(4.2, 1.4, g, .5); frame(-3.9, 2.4, 2, 1.5, 0xd39a6a, hill, g);
  const p = group(0, -.1, 1, g); p.rotation.x = -.2; box(4, 6.5, .5, 0xe8705f, 0, -3.25, -.05, p, .24); box(3.75, 6.25, .3, 0x4a3550, 0, -3.12, .14, p, .14);
  const wall = paint(100, 170, r => { ['#a5dfe0', '#b4e6e0', '#c6ecdd', '#dcf1d8', '#f5efd0', '#fbdfc0'].forEach((c, i) => r(c, 0, i * 29, 100, 29)); r('#ffffff', 12, 26, 20, 5); r('#ffffff', 17, 22, 10, 5); r('#ffffff', 68, 48, 22, 5); r('#ffffff', 74, 44, 10, 5); r('#4a3550', 38, 0, 24, 6); }), scr = plate(wall, 3.4, 5.8, 0, 0, .31, p);
  const rings = [1.35, 1.7].map(r => { const m = ring(r, .05, 0xffffff, 0, 1, .33, p); m.castShadow = false; return m; }); disc(1.1, .12, 0xfff6e6, 0, 1, .34, p); ball(.46, 0xf6c6a2, 0, 1.05, .5, p, 1, 1.05, .4); ball(.52, 0x8a4a56, 0, 1.36, .44, p, 1.05, .7, .4); for (const x of [-.17, .17]) ball(.06, 0x4a3550, x, 1.06, .69, p); for (const x of [-.3, .3]) ball(.09, 0xf09a88, x, .92, .66, p, 1, .6, .4); ball(.66, 0x7fb8b0, 0, .34, .4, p, 1, .5, .3);
  box(3, .98, .16, 0x6aa9ae, 0, -2.4, .3, p, .4); const chev = [0, 1, 2].map(i => { const c = group(-.1 + i * .42, -1.91, .5, p); for (const s of [-1, 1]) { const b = box(.32, .1, .06, 0xffffff, 0, s * .1 - .05, 0, c, .03); b.rotation.z = -s * .75; } return c; });
  const knob = group(0, -1.91, .56, p); disc(.48, .26, 0xef6a5a, 0, 0, 0, knob); box(.56, .18, .12, 0xffffff, 0, -.09, .17, knob, .07); let t, held;
  return { begin() { t = 0; held = false; },
    step(dt, c) { const b = K.clock(); p.position.x = Math.sin(b * 55) * .05 * (b % 1.1 < .55); rings.forEach((r, i) => { r.visible = (b * 3 + i) % 2 < 1.1; }); chev.forEach((c, i) => c.visible = (b * 4 + 3 - i | 0) % 4 !== 0);
      if (c.hit && dist(c, V(knob)) < 1.1) { held = true; tick(500); } if (!c.down) held = false; t = held ? clamp((c.x + 1.02) / 2.04, 0, 1) : Math.max(0, t - dt * 2.5); knob.position.x = -1 + t * 2; S.prog = t; return t > .96; },
    hint: () => held ? { x: 1.3, y: V(knob).y, hold: 1, hi: knob } : { ...V(knob), hold: 1, g: 'drag', to: { x: 1.2, y: V(knob).y }, say: 'Slide|to hang up', hi: knob } };
});

game('door', 'warm', 'wood', g => {
  pot(-4.6, -2.3, 0xe58a7a, g, 1.25); frame(4.5, 2.2, 1.7, 2, 0x8a5a4a, r => { r('#fbeed4', 0, 0, 60, 60); r('#e58a7a', 12, 20, 20, 22); r('#e58a7a', 12, 12, 6, 9); r('#e58a7a', 26, 12, 6, 9); r('#4a3550', 17, 27, 3, 4); r('#4a3550', 25, 27, 3, 4); }, g); box(3.4, .12, 2, 0xb98a76, 0, FY, 1.2, g, .05); box(2.8, .14, 1.5, 0xd9b094, 0, FY + .02, 1.2, g, .05);
  box(4.4, 7.2, .1, 0xc99184, 0, FY, -3.75, g); box(3.2, 6, .06, 0xf0c5a4, 0, FY + .3, -3.68, g); const hall = group(0, FY, -2.9, g); hall.rotation.y = -Math.PI / 2; const man = room.courier.clone(true); man.visible = true; man.position.set(0, 0, 0); hall.add(man); hall.scale.setScalar(1.75);
  for (const x of [-1.72, 1.72]) box(.46, 6.6, .5, 0xfff6e6, x, FY, -1.7, g); box(4.1, .5, .6, 0xfff6e6, 0, FY + 6.2, -1.7, g);
  const door = group(1.45, FY, -1.45, g); box(2.9, 6.2, .24, 0x5fa5a0, -1.45, 0, 0, door, .1); for (const [y, h] of [[.45, 2.2], [3.1, 2.6]]) for (const x of [-.82, -2.08]) { box(1, h, .1, 0x4b918e, x, y, .13, door, .08); box(.8, h - .2, .1, 0x7cbab0, x, y + .1, .16, door, .08); } const knob = group(-2.62, 2.9, .3, door); ball(.27, 0xf6c65c, 0, 0, .08, knob); disc(.34, .1, 0xdb9f3e, 0, 0, -.12, knob);
  const clip = group(0, 0, 4, g); clip.rotation.x = -TILT; box(5.3, 6.2, .3, 0xc28a5f, 0, -3.1, 0, clip, .2); box(1.8, .55, .34, 0xf6c65c, 0, 2.7, .12, clip, .16); disc(.2, .3, 0xfff1cf, 0, 3.2, .1, clip);
  const cv = document.createElement('canvas'); cv.width = 146; cv.height = 172; const q = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; plate(tex, 4.7, 5.55, 0, -.12, .17, clip);
  const btn = group(1.3, -2, .3, clip); box(1.7, 1.1, .24, 0x3f8f5a, 0, -.6, 0, btn, .2); const cap = group(0, 0, .16, btn); box(1.6, 1, .26, 0x74cf86, 0, -.5, 0, cap, .2); for (const r of [.78, -.78]) { const m = box(.72, .17, .1, 0xffffff, 0, -.085, .17, cap, .06); m.rotation.z = r; }
  const padHi = group(0, .1, .2, clip); { const m = box(4.2, 2.6, .02, 0xffffff, 0, -1.3, 0, padHi, .01); m.visible = false; } let step, open, ink, held, lx, ly, slide;
  const pad = c => ({ x: (c.x + 2.35) / 4.7 * 146, y: (2.655 - c.y) / 5.55 * 172 });
  return { begin() { step = 0; open = 0; ink = 0; held = false; slide = 1; const r = (c, x, y, w, h) => { q.fillStyle = c; q.fillRect(x, y, w, h); }; r('#fffaf0', 0, 0, 146, 172); r('#ef7a68', 10, 9, 46, 8); for (const [y, w] of [[24, 100], [32, 78]]) r('#e2d2bb', 10, y, w, 3); r('#f9ecd6', 8, 42, 130, 78); for (let i = 0; i < 130; i += 6) { r('#d9b894', 8 + i, 42, 3, 1); r('#d9b894', 8 + i, 119, 3, 1); } r('#d9b894', 16, 106, 114, 2); for (let i = 0; i < 6; i++) { r('#ef7a68', 16 + i, 95 + i, 2, 2); r('#ef7a68', 21 - i, 95 + i, 2, 2); } for (const [y, w] of [[134, 56], [142, 40], [150, 50]]) r('#e2d2bb', 10, y, w, 3); tex.needsUpdate = true; },
    step(dt, c) {
      door.rotation.y = lerp(door.rotation.y, open * 1.45, .25); clip.position.copy(at(0, -11 * slide, 4)); slide = lerp(slide, step ? 0 : 1, .18); btn.visible = true; cap.position.z = step === 2 ? .16 + Math.sin(K.clock() * 8) * .03 : .02;
      if (step === 0) { if (c.hit && Math.abs(c.x) < 2.2 && Math.abs(c.y) < 4) { held = true; tick(300); } if (!c.down) held = false; if (held) open = clamp(open + (Math.abs(c.dx) + Math.abs(c.dy)) / 2.6, 0, 1); if (open >= 1) { step = 1; held = false; SFX.hop(); } }
      else if (step === 1 && slide < .08) { const p = pad(c), inside = p.x > 8 && p.x < 138 && p.y > 38 && p.y < 124; if (c.down && inside) { if (lx !== null) { const n = Math.max(1, Math.hypot(p.x - lx, p.y - ly) | 0); q.fillStyle = '#4a6796'; for (let i = 0; i <= n; i++) q.fillRect(lerp(lx, p.x, i / n) - 2 | 0, lerp(ly, p.y, i / n) - 2 | 0, 4, 4); tex.needsUpdate = true; ink += Math.hypot(c.dx, c.dy); if (Math.random() < .25) hiss(.05, 3500, .1); } lx = p.x; ly = p.y; } else lx = null; if (ink > 9) { step = 2; tick(880); } }
      else if (step === 2 && c.hit && Math.abs(c.x - V(btn).x) < 1.1 && Math.abs(c.y - V(btn).y) < .9) { S.prog = 1; return true; }
      S.prog = step === 0 ? open * .25 : step === 1 ? .25 + clamp(ink / 9, 0, 1) * .5 : .75; },
    hint() { if (step === 0) { const k = V(knob); return held ? { x: 1.4, y: 0, hold: 1, hi: door } : { ...k, hold: 1, g: 'drag', to: { x: k.x + 2.4, y: k.y }, say: 'Drag|it open', hi: knob }; }
      if (step === 1) { const t = K.clock() * 9; return { x: Math.sin(t) * 1.4, y: .1 + Math.sin(t * .37) * .6, hold: 1, wide: 1, g: 'scrub', at: { x: 0, y: .1 }, say: 'Scribble|your name here', off: slide > .15 }; } return { ...V(btn), tap: 1, g: 'tap', say: 'Tap|the green X', hi: btn }; } };
});

game('shutter', 'bed', 'wood', g => {
  const Z = -3.8, W = 2.7, H = 2.35, w = group(0, .75, Z, g); plate(skyT, W * 2, H * 2, 0, 0, .05, w); for (const s of [-1, 1]) { box(.4, H * 2 + .7, .4, 0xfff6e6, s * (W + .1), -H - .35, .1, w); box(W * 2 + .7, .4, .4, 0xfff6e6, 0, s * (H + .1) - .2, .1, w); } box(.2, H * 2, .16, 0xfff6e6, 0, -H, .1, w, .06); box(W * 2, .2, .16, 0xfff6e6, 0, -.1, .1, w, .06); box(W * 2 + 1.6, .3, 1.2, 0xd39a6a, 0, -H - .72, .45, w, .1);
  for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) cyl(.32, 6.2, i % 2 ? 0xfbe3c8 : 0xf6d2b4, s * (3.75 + i * .42), -3.1, .3, w); ring(.95, .13, 0xf2a08c, s * 4.35, -.9, .3, w).rotation.x = 1.4; } cyl(.12, 12, 0xd39a6a, 0, 0, 0, w).rotation.z = Math.PI / 2; w.children[w.children.length - 1].position.set(0, 3.15, .5);
  { const f = group(1.3, -H - .42, .7, w); f.scale.setScalar(.5); cyl(.55, .9, 0xe58a7a, 0, 0, 0, f, .7); for (const [x, y, c] of [[-.5, 1.5, 0xfff1b8], [0, 1.9, 0xf7a9a0], [.5, 1.5, 0xffffff]]) { cyl(.06, y - .7, 0x7cb36a, x * .7, .8, 0, f); for (let i = 0; i < 5; i++) ball(.2, c, x + Math.cos(i * 1.257) * .24, y + Math.sin(i * 1.257) * .24, .1, f); ball(.15, 0xf6c65c, x, y, .22, f); } }
  const L = W - .06, sh = [-1, 1].map(s => { const h = group(s * W, 0, .5, w); box(L, H * 2, .16, 0xe88f76, -s * L / 2, -H, 0, h, .1); box(L - .5, H * 2 - .6, .1, 0xc96f5c, -s * L / 2, -H + .3, .07, h, .05); for (let i = 0; i < 9; i++) { const b = box(L - .56, .4, .14, 0xf6a88d, -s * L / 2, -H + .42 + i * .45, .12, h, .1); b.rotation.x = -.35; } const k = group(-s * (L - .16), 0, .22, h); ball(.2, 0xf6c65c, 0, 0, 0, k); h.userData = { s, k }; return h; });
  const bolt = group(-.75, .75, Z + 1, g); box(1.9, .36, .26, 0xf6c65c, .75, -.18, 0, bolt, .12); ball(.27, 0xfff6e6, 1.55, 0, .1, bolt); disc(.24, .2, 0xdb9f3e, 0, 0, .06, bolt); const O = [0, 0], shut = [0, 0]; let held, bp;
  const edge = i => { const s = i ? 1 : -1; return { x: s * (W - Math.cos(O[i]) * L), y: V(w).y }; };
  return { begin() { O[0] = O[1] = 1.75; shut[0] = shut[1] = 0; held = -1; bp = 0; },
    step(dt, c) { const t = K.clock();
      if (c.hit) for (const i of [0, 1]) if (!shut[i] && dist(c, edge(i)) < 2.1 && held < 0) { held = i; tick(300); } if (!c.down) held = -1;
      for (const i of [0, 1]) { const s = i ? 1 : -1; if (shut[i]) O[i] = lerp(O[i], 0, .3); else if (held === i) { O[i] = lerp(O[i], Math.acos(clamp((W - s * c.x) / L, -.4, 1)), .35); if (O[i] < .42) { shut[i] = 1; held = -1; tone(110, .14, 'triangle', .3, 0, 70); hiss(.05, 1500, .25); } } else O[i] = lerp(O[i], 1.75 + Math.sin(t * 8 + i) * .15, .05); sh[i].rotation.y = s * O[i]; }
      if (!(shut[0] && shut[1]) && Math.random() < .12) spark(-2 + Math.random() * 4, Math.random() * 3 - .5, Math.random() < .5 ? '#ffffff' : '#a9cf98', 1);
      const both = shut[0] && shut[1]; if (both && c.hit && dist(c, V(bolt, .75, 0, 0)) < 1.7) bp = 1; bolt.rotation.z = lerp(bolt.rotation.z, both && bp ? 0 : 1.1, .35); bolt.visible = !!both; S.prog = (shut[0] + shut[1]) * .4 + bp * .2; return bp && bolt.rotation.z < .15; },
    hint() { const i = held >= 0 ? held : shut[0] ? shut[1] ? -1 : 1 : 0; if (i < 0) return { ...V(bolt, .75, 0, 0), tap: 1, g: 'tap', say: 'Tap|the latch', hi: bolt }; const e = edge(i); return held >= 0 ? { x: i ? -.3 : .3, y: e.y, hold: 1, hi: sh[i] } : { ...e, hold: 1, g: 'drag', to: { x: 0, y: e.y }, say: 'Drag|it shut', hi: sh[i] }; } };
});

game('microwave', 'kit', 'cream', g => {
  shelf(-2.2, 2.05, g); pot(-5, -2.4, 0xf2c27a, g, .9); const m = group(-.7, FY + .15, -1.4, g), C = 0xfff3df, CD = 0xeeddc0; for (const x of [-2.7, 2.7]) box(.6, .2, 2, 0x8a6a78, x, -.15, 0, m, .06);
  box(6.9, .36, 3.1, C, 0, 0, 0, m); box(6.9, .36, 3.1, C, 0, 3.7, 0, m); box(.36, 4.06, 3.1, C, -3.27, 0, 0, m); box(1.75, 4.06, 3.1, C, 2.57, 0, 0, m); box(4.9, 3.6, .2, 0x8b6d80, -.6, .25, -1.3, m); const inner = lit(new THREE.PlaneGeometry(4.7, 3.5), 0xffe0a0, -.65, 2, -1.15, m); cyl(1.45, .12, 0xcfe9e4, -.65, .34, 0, m);
  box(1.25, .62, .08, 0x5a4660, 2.55, 3.05, 1.54, m, .06); const led = lit(new THREE.PlaneGeometry(.86, .24), 0xff7a5c, 2.55, 3.36, 1.62, m); for (let i = 0; i < 6; i++) box(.46, .36, .14, [0xf7c9b0, 0xcfe5da][(i / 2 | 0) % 2], 2.26 + (i % 2) * .58, .95 + (i / 2 | 0) * .62, 1.54, m, .1);
  const dr = group(-3.3, 0, 1.6, m); box(5.05, 3.86, .26, C, 2.52, .1, 0, dr, .12); box(3.8, 2.7, .1, 0x7a6076, 2.35, .7, .12, dr, .14); box(3.5, 2.4, .1, 0x957a90, 2.35, .85, .14, dr, .1); for (const [x, l] of [[1.4, 1.3], [1.9, .8]]) { const b = box(l, .16, .06, 0xb9a0b0, x, 2.2, .2, dr, .05); b.rotation.z = .7; } const han = box(.26, 2.4, .34, 0xf2a08c, 4.68, .85, .26, dr, .12);
  const food = group(0, 0, 0, g); cyl(1, .16, 0xffffff, 0, 0, 0, food, 1.35); cyl(.55, .62, 0xef7a68, 0, .14, 0, food, 1.02); cyl(1.06, .14, 0xf9a08c, 0, .7, 0, food); cyl(.9, .06, 0xf6b45c, 0, .8, 0, food); for (const [x, z, c] of [[-.36, .24, 0xfff3df], [.36, .1, 0x93c47a], [0, -.36, 0xfff3df], [.08, .46, 0x93c47a], [-.1, 0, 0xef9a5a]]) ball(.17, c, x, .88, z, food);
  const mat = group(4.1, FY, 2, g); const mt = cyl(1.6, .06, 0xf2a08c, 0, 0, 0, mat); cyl(1.35, .08, 0xfbe0cc, 0, 0, 0, mat); cyl(.9, .1, 0xf2a08c, 0, 0, 0, mat); cyl(.7, .11, 0xfbe0cc, 0, 0, 0, mat);
  const home = new THREE.Vector3(-1.35, FY + .6, -1.4), rest = new THREE.Vector3(4.1, FY + .1, 2); let step, op, held;
  return { begin() { step = 0; op = 0; held = false; food.position.copy(home); },
    step(dt, c) { op = lerp(op, step === 0 || step === 3 ? 0 : 1, .2); dr.rotation.y = -op * 1.95; const b = K.clock(); led.material.color.set((b * 5 | 0) % 2 ? 0xff7a5c : 0x7a4a5a); { const f = V(food, 0, 1.3, 0); if (op > .5) steam(f.x, f.y); }
      if (step === 0 && c.hit && c.x > -4.4 && c.x < 2.6 && c.y > -3 && c.y < 2.4) { step = 1; tick(420); }
      else if (step === 1) { const f = V(food, 0, .5, 0); if (c.hit && dist(c, f) < 1.8 && op > .6) { held = true; tick(500); } if (held) { food.position.lerp(at(c.x, c.y - .4, lerp(food.position.z, 2.2, .2)), .5); food.position.y = Math.max(food.position.y, FY + .1); } else if (food.position.x < 2.4) food.position.lerp(home, .2); if (held && !c.down) held = false; if (food.position.x > 3.1) { held = false; step = 2; tone(320, .1, 'triangle', .15); } }
      else if (step === 2) { food.position.lerp(rest, .3); if (c.hit && c.x < 2.8) step = 3; } else if (step === 3) { food.position.lerp(rest, .3); if (op < .08) { tone(140, .12, 'triangle', .3, 0, 80); S.prog = 1; return true; } } S.prog = step * .33; },
    hint() { if (step === 0) return { ...V(dr, 4.68, 2, .3), tap: 1, g: 'tap', say: 'Tap|to open', hi: dr }; if (step === 1) { const f = V(food, 0, .5, 0); return held ? { x: 4.1, y: V(mat).y + .3, hold: 1, hi: mat } : { ...f, hold: 1, g: 'drag', to: { x: 4.1, y: V(mat).y + .3 }, say: 'Drag|the soup out', hi: food }; } return { ...V(dr, 2.5, 2, 0), tap: 1, g: 'tap', say: 'Tap|to shut it', hi: dr }; } };
});

game('kettle', 'kit', 'cream', g => {
  shelf(-3.4, 2.05, g); box(9.4, 2.9, 5, 0xfff3df, 0, FY - .4, -1, g, .24); box(9, .2, 4.6, 0x6e5870, 0, FY + 2.42, -1, g); cyl(1.7, .16, 0x8b7490, 0, FY + 2.6, -.8, g); ring(1.25, .1, 0x5a4660, 0, FY + 2.82, -.8, g).rotation.x = Math.PI / 2; for (const x of [-3.5, 3.5]) { disc(.5, .3, 0xf2c27a, x, FY + .95, 1.55, g); box(.14, .7, .12, 0xffffff, x, FY + .6, 1.72, g, .05); }
  const fl = []; for (let i = 0; i < 11; i++) { const a = i / 11 * 6.28, f = lit(new THREE.SphereGeometry(.2, 10, 8), i % 2 ? 0x7fd0f0 : 0xc8f0ff, Math.cos(a) * 1.15, FY + 2.85, -.8 + Math.sin(a) * 1.15, g); fl.push(f); }
  const k = group(0, FY + 2.95, -.8, g); lathe([[.001, 0], [1.25, .02], [1.55, .35], [1.5, 1], [1.05, 1.7], [.6, 2], [.001, 2.05]], 0x5fa9a4, 0, 0, 0, k); cyl(.62, .2, 0x4b918e, 0, 1.92, 0, k); ball(.22, 0xf6c65c, 0, 2.3, 0, k); const sp = group(1.25, .85, 0, k); sp.rotation.z = -.8; cyl(.34, 1.25, 0x5fa9a4, 0, 0, 0, sp, .2); cyl(.25, .18, 0x4b918e, 0, 1.2, 0, sp); ring(1.05, .13, 0xc98a5f, 0, 1.75, 0, k, Math.PI); for (const [x, y] of [[-.5, .9], [0, .6], [.4, 1.05]]) { for (let i = 0; i < 5; i++) ball(.13, 0xfff6e6, x + Math.cos(i * 1.257) * .16, y + Math.sin(i * 1.257) * .16, 1.48 - Math.abs(x) * .3, k, 1, 1, .4); ball(.09, 0xf6c65c, x, y, 1.55 - Math.abs(x) * .3, k); }
  const kn = group(0, FY + .95, 1.6, g); disc(1.2, .28, 0xf2c27a, 0, 0, 0, kn); for (let i = 0; i < 9; i++) { const a = -2.2 + i * .55; ball(.07, 0xffffff, Math.sin(a) * 1.04, Math.cos(a) * 1.04, .16, kn); } const dial = group(0, 0, .3, kn); disc(.86, .4, 0xef7a68, 0, 0, 0, dial); box(.26, 1.45, .3, 0xffffff, 0, -.72, .2, dial, .12); let a, sum, held; const NEED = 5;
  return { begin() { sum = 0; held = false; dial.rotation.z = 0; },
    step(dt, c) { const p = V(kn), n = Math.atan2(c.y - p.y, c.x - p.x); if (c.down && !held && dist(c, p) < 2.6) { held = true; a = n; } if (!c.down) held = false; if (held) { let d = n - a; d = Math.atan2(Math.sin(d), Math.cos(d)); if (dist(c, p) > .25) { sum += Math.min(.5, Math.abs(d)); dial.rotation.z += d; if ((sum * 3 | 0) !== ((sum - Math.abs(d)) * 3 | 0)) tone(900, .03, 'square', .04); } a = n; }
      S.prog = clamp(sum / NEED, 0, 1); const h = 1 - S.prog, b = K.clock(); fl.forEach((f, i) => f.scale.set(1, Math.max(.01, h * (1.7 + Math.sin(b * 20 + i * 2) * .5)), 1)); k.rotation.z = Math.sin(b * 45) * .03 * h; if (Math.random() < .3 * h) { const s = V(sp, 0, 1.5, 0); spark(s.x, s.y, '#fffaf0', 1); } return sum >= NEED; },
    hint() { const p = V(kn), t = K.clock() * 7; return { x: p.x + Math.cos(t) * 1.2, y: p.y + Math.sin(t) * 1.2, hold: 1, wide: 1, g: 'twist', at: p, say: 'Twist|it round', hi: kn }; } };
});

game('alarm', 'bed', 'desk', g => {
  const l = group(4.8, FY, -2.2, g); cyl(.85, .3, 0xf6c65c, 0, 0, 0, l); lathe([[.3, 0], [.55, .5], [.3, 1.1], [.2, 1.9]], 0xf7a48f, 0, .3, 0, l); cyl(1.75, 2, 0xffe6b0, 0, 2, 0, l, 1.05); books(-4.8, -1.4, g, .3); frame(-3.9, 2.5, 2, 1.5, 0xfff3df, hill, g); { const q = mug(-4.7, 1.6, 0xf2a08c, g); q.scale.setScalar(.85); }
  const k = group(0, 0, .6, g), R = 0xef7a68; for (const s of [-1, 1]) { const f = cyl(.12, .6, 0xc98a5f, s * .75, 0, 0, k); f.rotation.z = s * .45; ball(.44, 0xf6c65c, s * .78, 2.75, 0, k, 1, .72, 1).rotation.z = -s * .5; } box(.14, .5, .14, 0xc98a5f, 0, 2.6, 0, k, .05); ball(.2, 0xf6c65c, 0, 3.12, 0, k);
  disc(1.32, .75, R, 0, 1.5, 0, k); disc(1.07, .1, 0xfff8ea, 0, 1.5, .38, k); for (let i = 0; i < 12; i++) { const a = i * .5236; ball(i % 3 ? .05 : .085, 0xc9a08a, Math.sin(a) * .88, 1.5 + Math.cos(a) * .88, .46, k); } for (const [r, h] of [[.4, .72], [-1.4, .5]]) { const q = group(0, 1.5, .47, k); q.rotation.z = r; box(.1, h, .06, 0x5a4660, 0, 0, 0, q, .04); } for (const x of [-.36, .36]) { ball(.1, 0x5a4660, x, 1.38, .46, k); ball(.13, 0xf7b0a0, x * 1.7, 1.16, .44, k, 1, .6, .4); } const mo = ring(.16, .04, 0x5a4660, 0, 1.1, .47, k, Math.PI);
  let n, x, tx, t, fly; return { begin() { n = 0; x = tx = 0; t = 1.1; fly = 0; },
    step(dt, c) { const b = K.clock(); if ((t -= dt) < 0) { t = 1; const o = [-3, 0, 2.7].filter(q => q !== tx); tx = o[Math.random() * 2 | 0]; } const d = tx - x; x += Math.sign(d) * Math.min(Math.abs(d), dt * 13); fly = Math.min(1, Math.abs(d) / 3); k.position.set(x, FY + Math.sin(fly * Math.PI) * 1.3, .6); k.rotation.z = Math.sin(b * 50) * .1;
      if (c.hit) { const p = V(k, 0, 1.6, 0); if (dist(c, p) < 1.9) { n++; tick(500 + n * 180); spark(p.x, p.y + .8, '#ffd94a', 2); k.scale.y = .55; t = .12; } } k.scale.y = lerp(k.scale.y, 1, .15); S.prog = n / 3; return n >= 3; },
    hint: () => ({ ...V(k, 0, 1.6, 0), tap: 1, g: 'tap', say: n ? 'Again!|' : 'Smack|it!', hi: k, up: 1.9 }) };
});

const SYM = [['#ef7a68', '#f9a08c', '#cf5a50', 0xc95a50, ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']], ['#eeb04a', '#f9cd7c', '#cf8f34', 0xc98a34, ['...#...', '..###..', '#######', '.#####.', '.##.##.', '.#...#.']], ['#5fa9a4', '#86c7bd', '#478a88', 0x458684, ['.#.#.', '#.#.#', '.###.', '#####', '.###.']], ['#6d93c0', '#93b4d8', '#5276a2', 0x50749e, ['#####', '...#.', '..#..', '.#...', '#####']], ['#a183bd', '#c0a6d6', '#82669f', 0x80659c, ['..#..', '.###.', '#####', '.###.', '..#..']]];
game('tv', 'warm', 'desk', g => {
  pot(-5.4, -2.4, 0x7fb8b0, g, 1.1); const tv = group(0, 0, -2.8, g); box(9, 4.6, .7, 0x6e5870, 0, -.75, 0, tv, .3); box(8.5, 4.1, .3, 0x4a3550, 0, -.5, .28, tv, .2); for (const x of [-2.4, 2.4]) { const f = box(.3, 1.2, .5, 0xc98a5f, x, -1.75, .1, tv, .1); f.rotation.z = x * .1; } for (const s of [-1, 1]) { const q = group(s * .2, 3.8, -.1, tv); q.rotation.z = -s * .5; cyl(.05, 1.3, 0x8b7490, 0, 0, 0, q); ball(.14, 0xf2a08c, 0, 1.35, 0, q); }
  const back = lit(new THREE.PlaneGeometry(8.1, 3.75), 0x5c8a9c, 0, 1.55, .45, tv), T = SYM.map(s => pix(s[4], '#fffaf0', s[0], s[1], s[2])), rim = lit(new THREE.PlaneGeometry(1.86, 1.86), 0xffd970, 0, 1.55, .5, tv), slots = [0, 1, 2, 3].map(i => plate(T[0], 1.6, 1.6, -2.95 + i * 1.97, 1.55, .55, tv));
  const rm = group(0, FY + .35, 2, g); rm.rotation.x = .78; box(8.9, .6, 2.6, 0x8b7490, 0, -.35, 0, rm, .28); box(8.5, .1, 2.2, 0xa58fae, 0, .2, 0, rm, .05); const keysB = T.map((t, i) => { const b = group(-3.3 + i * 1.65, .3, 0, rm); box(1.42, .42, 1.42, SYM[i][3], 0, 0, 0, b, .18); const p = plate(t, 1.14, 1.14, 0, .44, 0, b); p.rotation.x = -Math.PI / 2; return b; });
  let seq, i, miss; const show = () => slots.forEach((s, k) => s.material.color.set(k < i ? 0x6a7c8a : 0xffffff));
  return { begin() { const a = [0, 1, 2, 3, 4]; seq = [0, 1, 2, 3].map(() => a.splice(Math.random() * a.length | 0, 1)[0]); i = 0; miss = 0; slots.forEach((s, k) => { s.material.map = T[seq[k]]; s.material.needsUpdate = true; }); show(); },
    step(dt, c) { back.material.color.set((K.clock() * 5 | 0) % 2 ? 0x5c8a9c : 0x6594a5); rim.position.x = slots[Math.min(i, 3)].position.x; if (c.hit) keysB.forEach((b, k) => { const p = V(b, 0, .4, 0); if (Math.abs(c.x - p.x) < .82 && Math.abs(c.y - p.y) < 1) { b.position.y = .06; if (seq[i] === k) { i++; miss = 0; tick(440 + i * 110); spark(p.x, p.y + .5, '#ffd94a', 2); } else { i = 0; miss = 1; bad(); } show(); } }); keysB.forEach(b => b.position.y = lerp(b.position.y, .3, .15)); S.prog = i / 4; return i >= 4; },
    hint() { const k = keysB[seq[Math.min(i, 3)]], p = V(k, 0, .4, 0); return i ? { ...p, tap: 1, g: 'match', at: V(slots[Math.min(i, 3)]), say: 'Now|this one', lab: V(slots[Math.min(i, 3)]) } : { ...p, tap: 1, g: 'tap', say: miss ? 'Oops,|start again' : 'Tap|the matching button', hi: k }; } };
});

game('pigeon', 'warm', 'desk', g => {
  const w = group(0, 1.2, -3.8, g), W = 3.5, H = 2.5; plate(skyT, W * 2, H * 2, 0, 0, .05, w); for (const s of [-1, 1]) { box(.42, H * 2 + .7, .4, 0xfff6e6, s * (W + .1), -H - .35, .1, w); box(W * 2 + .7, .42, .4, 0xfff6e6, 0, s * (H + .1) - .2, .1, w); } box(.2, H * 2, .16, 0xfff6e6, 0, -H, .1, w, .06); box(W * 2 + 1.4, .34, 1.8, 0xd39a6a, 0, -H - .72, .8, w, .12); pot(-4.9, -2.2, 0xe58a7a, g, .85); mug(4.9, -1.6, 0x7fb8b0, g);
  const p = group(0, 0, -2.6, g), B = 0xa9aed0, BD = 0x8d92ba; ball(1, B, 0, .95, 0, p, 1.25, .92, .9); ball(.7, 0xc6cae2, .45, .72, .35, p, 1, .85, .7); const wing = ball(.68, BD, -.3, 1, .62, p, 1.25, .72, .4); wing.rotation.z = .25; for (let i = 0; i < 3; i++) { const f = ball(.3, 0x7a7faa, -.75 - i * .1, .72 + i * .2, .72, p, 1.5, .4, .3); f.rotation.z = .25; } const tl = box(1, .24, .7, 0x7a7faa, -1.5, .72, 0, p, .1); tl.rotation.z = .25; for (const x of [-.1, .35]) box(.1, .3, .1, 0xf2a08c, x, -.12, .2, p, .04);
  const hd = group(.95, 1.75, .1, p); ball(.62, 0x6db0a2, 0, .15, 0, hd); ball(.5, 0xa892c4, -.12, -.35, 0, hd, 1.05, .6, 1); const bk = mesh(new THREE.ConeGeometry(.17, .5, 12), 0xf6b45c, .72, .1, .12, hd); bk.rotation.z = -1.65; ball(.15, 0xffffff, .28, .3, .48, hd); ball(.09, 0x4a3550, .32, .3, .6, hd); ball(.13, 0xf7b0a0, .1, .02, .55, hd, 1, .6, .4);
  const m = group(0, 0, 4, g); m.position.copy(at(0, -3.3, 4)); m.rotation.x = -TILT; box(7.6, 1.15, .24, 0x6e5870, 0, -.57, 0, m, .3); box(7.2, .75, .12, 0xfff3df, 0, -.37, .12, m, .2); const green = box(2.5, .75, .14, 0x8fd69a, 1.62, -.37, .15, m, .1); const fill = group(0, 0, .3, m); box(.34, 1.2, .24, 0xef7a68, 0, -.6, 0, fill, .12); let v, dn, n, hop;
  return { begin() { v = 0; dn = 1; n = 0; hop = 0; },
    step(dt, c) { const b = K.clock(); if (c.down) { v += dn * dt * 1.05; if (v > 1) { v = 1; dn = -1; } if (v < 0) { v = 0; dn = 1; } if (Math.random() < .2) hiss(.08, 1500 + v * 2500, .05 + v * .08); } if (c.up && v > .08) { if (v > .53 && v < .92) { n++; hop = 1; hiss(.4, 3800, .4); tick(900); for (let i = 0; i < 8; i++) spark((Math.random() - .5) * 2.4, 1, i % 2 ? '#a9aed0' : '#fff', 0); } else bad(); } if (!c.down) { v = 0; dn = 1; }
      fill.position.x = -3.45 + v * 6.9; hop = Math.max(0, hop - dt * 1.6); p.position.set(n ? 1.4 : -.8, -1.6 + Math.sin(hop * Math.PI) * 1.2, -2.6); hd.position.x = .95 + Math.sin(b * 9) * .1; wing.rotation.z = .25 + Math.sin(b * 30) * .7 * hop; p.rotation.y = n ? 3.0 : .1; S.prog = n / 2; return n >= 2 && hop < .5; },
    hint: () => ({ x: 0, y: -1.2, hold: v < .68 ? 1 : 0, wide: 1, still: 1, g: 'hold', at: { x: v > 0 ? 1.62 : -3.4, y: -3.3 }, lab: { x: v > 0 ? 1.62 : -1.7, y: -3.1 }, always: 1, say: v > .53 && v < .92 ? 'Let go|now!' : v > 0 ? 'Keep holding|' : n ? 'Hold|one more hiss' : 'Hold|to hiss', hi: v > .5 ? green : fill }) };
});

game('faucet', 'kit', 'cream', g => {
  shelf(3.2, 2.05, g); pot(5.2, -2.4, 0xf2c27a, g, .85); box(8.4, .3, 4.4, 0xc9dcd8, -.4, FY - .06, 1.1, g); box(7.5, .12, 3.6, 0x8fb4b4, -.4, FY + .2, 1.1, g, .05); disc(.3, .1, 0x5a7a80, -.4, FY + .36, 1.4, g).rotation.x = 0; const M1 = 0xdbe7e6, tap = group(-2.7, FY, -1.3, g); cyl(.75, .35, 0xc2d3d2, 0, 0, 0, tap); cyl(.42, 3.4, M1, 0, .2, 0, tap); const bend = ring(1, .4, M1, 1, 3.55, 0, tap, Math.PI); cyl(.42, .9, M1, 2, 2.65, 0, tap); cyl(.5, .28, 0xc2d3d2, 2, 2.5, 0, tap);
  for (let i = 0; i < 9; i++) ball(.22 + (i % 3) * .09, 0xffffff, -3.4 + i * .8, FY + .34, 2.2 + (i % 2) * .4, g); const wh = group(2.3, .2, .4, g); cyl(.34, 3.3, 0xc2d3d2, 0, -3.3, -.3, wh); disc(1.35, .3, 0x6fa9b8, 0, 0, 0, wh); const spin = group(0, 0, .3, wh); for (let i = 0; i < 4; i++) { const h = group(0, 0, 0, spin); h.rotation.z = i * Math.PI / 2; box(.5, 1.6, .42, 0xfff6e6, 0, .1, 0, h, .2); ball(.42, 0xf28b78, 0, 1.75, 0, h); } ball(.5, 0xf6c65c, 0, 0, .25, spin); const dr = lit(new THREE.SphereGeometry(.24, 12, 10), 0xaee6f7, -.7, 0, -1.2, g); let sum;
  return { begin() { sum = 0; spin.rotation.z = 0; },
    step(dt, c) { if (c.down && dist(c, V(wh)) < 2.8) { const d = Math.abs(c.dx) + Math.abs(c.dy) * .5; sum += d; spin.rotation.z -= d * .55; if (Math.random() < d) tone(500 + Math.random() * 200, .03, 'square', .03); } S.prog = clamp(sum / 13, 0, 1); const t = K.clock() * (1.5 - S.prog) % 1; dr.position.y = -.7 - t * t * 2; const s = 1.2 - S.prog * .6; dr.scale.set(s, s * 1.35, s); return sum > 13; },
    hint() { const p = V(wh); return { x: p.x + Math.sin(K.clock() * 9) * 1.9, y: p.y, hold: 1, wide: 1, g: 'scrub', at: p, say: 'Swipe|side to side', hi: wh, up: 2.3 }; } };
});

game('vacuum', 'warm', 'wood', g => {
  box(1, 1.3, .12, 0xffffff, 4.2, FY + 1.95, -3.9, g); for (const x of [4, 4.4]) for (const y of [2.25, 2.75]) box(.09, .22, .08, 0x8b7490, x, FY + y, -3.83, g, .02); pot(-4.8, -2.7, 0xe58a7a, g, 1.1); box(6, .1, 3.6, 0x7fb8b0, 1, FY, 1.6, g, .05); box(5.5, .12, 3.1, 0xfff3df, 1, FY, 1.6, g, .05); box(5.1, .14, 2.7, 0x93c4b8, 1, FY, 1.6, g, .05);
  const v = group(0, FY, 0, g); cyl(1.75, .75, 0xfff6e6, 0, .1, 0, v, 1.7); cyl(1.8, .3, 0xb7cfd0, 0, .06, 0, v); const topv = group(0, .85, 0, v); cyl(1.35, .1, 0x93c4b8, 0, 0, 0, topv); for (const s of [-1, 1]) { ball(.14, 0x4a3550, s * .5, .18, .72, topv, 1, .5, 1); ball(.18, 0xf7b0a0, s * .84, .14, .55, topv, 1, .3, .8); } const b = group(0, .06, -.12, topv); cyl(.62, .12, 0xc95a50, 0, 0, 0, b); const cap = cyl(.5, .24, 0xef7a68, 0, .08, 0, b); let n, t, s, sq;
  return { begin() { n = 0; t = Math.random() * 6; s = 1; sq = 0; },
    step(dt, c) { t += dt * s; v.position.set(Math.sin(t * 1.25) * 3.2, FY + .1, Math.sin(t * 2.1) * 2.1); v.rotation.y = Math.sin(t * 1.4) * .7; sq = Math.max(0, sq - dt * 4); cap.position.y = .2 - sq * .12; v.scale.y = 1 - sq * .25; if (Math.random() < .15) spark(v.position.x - 1.5, V(v).y, '#efd9bd', 1); if (c.hit) { const p = V(b); if (dist(c, p) < 1.4) { n++; sq = 1; s = -s * 1.2; tick(500 + n * 200); spark(p.x, p.y, '#ffd94a', 2); } } S.prog = n / 2; return n >= 2; },
    hint: () => ({ ...V(b, 0, .2, 0), tap: 1, g: 'tap', say: n ? 'Again!|' : 'Bop|the button', hi: b }) };
}, 1);

game('washer', 'kit', 'kit', g => {
  shelf(-4, 2.05, g); { const b = group(4.4, FY, -1.6, g); cyl(1.05, 1.5, 0xe3b488, 0, 0, 0, b, 1.3); for (let i = 0; i < 3; i++) ring(1.12 + i * .07, .07, 0xc98f62, 0, .35 + i * .42, 0, b).rotation.x = Math.PI / 2; for (const [x, y, c] of [[-.5, 1.6, 0xf7a9a0], [.45, 1.65, 0x93c4b8], [0, 1.9, 0xfff3df]]) ball(.62, c, x, y, 0, b, 1.1, .7, 1); }
  const w = group(0, FY, -1.4, g); box(4.5, 4.9, 3.6, 0xfff6e6, 0, .15, 0, w, .32); box(4.1, .8, .14, 0xe9dcc6, 0, 4, 1.76, w, .12); disc(.27, .24, 0xf2a08c, -1.5, 4.4, 1.9, w); disc(.27, .24, 0x93c4b8, -.8, 4.4, 1.9, w); const led = lit(new THREE.PlaneGeometry(1.1, .34), 0xff7a5c, 1.2, 4.4, 1.86, w); disc(1.62, .3, 0xc9dcd8, 0, 2.15, 1.75, w); disc(1.32, .34, 0x6fa9b8, 0, 2.15, 1.76, w); disc(1.2, .36, 0x8cc3cf, 0, 2.15, 1.76, w); const drum = group(0, 2.15, 1.98, w);[[.6, 0, 0xef7a68], [-.35, .55, 0xf6c65c], [-.3, -.55, 0xffffff], [.1, .1, 0xa183bd]].forEach(([x, y, c]) => ball(.36, c, x, y, 0, drum, 1.25, .8, .3)); const gl = box(.18, .8, .05, 0xffffff, -.75, 2.4, 2.1, w, .02); gl.rotation.z = -.5; let p, t;
  return { begin() { p = 0; t = 0; },
    step(dt, c) { t += dt; const q = 1 - p * .8, b = K.clock(); w.position.set(Math.sin(t * 1.5) * 2 * q + Math.sin(b * 55) * .1 * q, FY + Math.abs(Math.sin(b * 21)) * .14 * q, -1.4); w.rotation.z = Math.sin(b * 43) * .025 * q; drum.rotation.z = -b * 14 * q; led.material.color.set((b * 6 | 0) % 2 ? 0xff7a5c : 0xf6c65c); const on = c.down && dist(c, V(w, 0, 2.4, 1.8)) < 2.4; p = clamp(p + (on ? dt / 1.7 : -dt * .15), 0, 1); if (on && Math.random() < .12) spark(c.x, c.y + 1, '#fff', 1); if (Math.random() < .08) spark(w.position.x + (Math.random() - .5) * 3, 2, '#e3f4f7', 1); S.prog = p; return p >= 1; },
    hint: () => ({ ...V(w, 0, 2.4, 1.8), hold: 1, g: 'hold', always: 1, say: S.prog > .06 ? 'Keep|holding on!' : 'Hold|it down', hi: w, up: 1.5 }) };
});

game('blanket', 'bed', 'rug', g => {
  const b = group(0, .5, 0, g); b.rotation.x = .95; b.scale.setScalar(1.5); box(4.8, .6, 7.2, 0xc08a66, 0, -1, .4, b, .2); box(4.3, .6, 6.7, 0xfff6e6, 0, -.55, .4, b, .25); box(5, 1.7, .4, 0xd39a6a, 0, -1, -2.85, b, .2); for (const x of [-2.4, 2.4]) ball(.3, 0xf6c65c, x, .85, -2.85, b); ball(1, 0xffffff, 0, .1, -1.75, b, 1.5, .35, .75); ball(.7, 0xfbe3d4, -1.35, .1, -1.6, b, 1, .3, .8);
  const h = room.human.clone(true); h.position.set(0, .02, -2.6); b.add(h); const [head, torso, quilt] = h.children; const s = [1, 1]; let held; const cor = i => V(quilt, i ? 1.75 : -1.75, .3, 1.75); const tabs = [0, 1].map(i => { const t = group(i ? 1.75 : -1.75, .3, 1.75, quilt); ball(.26, 0xf6c65c, 0, 0, 0, t, 1, .6, 1); return t; });
  return { begin() { s[0] = s[1] = 1; held = -1; head.rotation.set(0, 0, 0); head.position.set(0, .5, 1.05); torso.rotation.set(0, 0, 0); },
    step(dt, c) { if (c.hit) { const d = [dist(c, cor(0)), dist(c, cor(1))], i = d[0] < d[1] ? 0 : 1; if (d[i] < 1.9 && s[i] > 0) { held = i; hiss(.1, 2500, .15); } } if (!c.down) held = -1; if (held >= 0) { const e = c.y - cor(held).y; if (e > 0) s[held] = Math.max(0, s[held] - Math.min(e / 2.4, dt * 3)); if (s[held] < .06) { s[held] = 0; const p = cor(held); spark(p.x, p.y, '#ff9c94', 2); held = -1; tick(600); } }
      const mid = (s[0] + s[1]) / 2; quilt.position.set((s[1] - s[0]) * .15, .02, mid * 1.75); quilt.rotation.y = (s[1] - s[0]) * -.32; const br = Math.sin(K.clock() * 1.6); quilt.scale.y = 1 + br * .05; torso.position.x = Math.sin(K.clock() * 40) * .025 * mid; torso.position.y = -.12; S.prog = 1 - mid; return !s[0] && !s[1]; },
    hint() { const i = held >= 0 ? held : s[0] > 0 ? 0 : 1, p = cor(i); return held >= 0 ? { x: p.x, y: p.y + 1.4, hold: 1, hi: tabs[i] } : { ...p, hold: 1, g: 'drag', to: { x: p.x, y: p.y + 2.3 }, say: 'Pull|this corner up', hi: tabs[i], side: i ? 1 : -1 }; } };
});

game('vase', 'kit', 'desk', g => {
  shelf(3.6, 2.05, g); { const f = group(-4.6, FY, -1.2, g); cyl(.7, .3, 0xfff3df, 0, 0, 0, f, 1.4); for (const [x, y, z, c] of [[-.5, .55, 0, 0xef7a68], [.5, .55, 0, 0xf6b45c], [0, .55, .5, 0xa9cf7c], [0, 1.1, 0, 0xef7a68]]) ball(.5, c, x, y, z, f); }
  const v = group(0, FY, .4, g); lathe([[.001, 0], [.85, .02], [1.05, .3], [1.75, 1.5], [1.5, 2.5], [.72, 3.2], [.7, 3.5], [1.05, 3.8], [.9, 3.82], [.5, 3.5]], 0xa183bd, 0, 0, 0, v); for (const [y, r] of [[1.05, 1.52], [2.15, 1.66]]) ring(r, .07, 0xf6d28a, 0, y, 0, v).rotation.x = Math.PI / 2; for (let i = 0; i < 5; i++) { const x = -1.1 + i * .55, z = Math.sqrt(Math.max(0, 1.75 ** 2 - x * x)); for (let k = 0; k < 5; k++) ball(.13, 0xfff3df, x + Math.cos(k * 1.257) * .17, 1.6 + Math.sin(k * 1.257) * .17, z, v, 1, 1, .5); ball(.09, 0xf6c65c, x, 1.6, z + .08, v); }
  for (const [x, y, c] of [[-.7, 4.9, 0xf7a9a0], [.1, 5.4, 0xfff1b8], [.8, 4.8, 0xffffff]]) { const st = cyl(.07, y - 3.4, 0x7cb36a, x * .6, 3.4, 0, v); st.rotation.z = -x * .3; for (let k = 0; k < 6; k++) ball(.27, c, x + Math.cos(k * 1.047) * .33, y + Math.sin(k * 1.047) * .33, 0, v, 1, 1, .5); ball(.22, 0xf6c65c, x, y, .14, v); } let a, p, t;
  return { begin() { a = Math.random() < .5 ? .3 : -.3; p = 0; t = 0; },
    step(dt, c) { t += dt; a += (a * 1.5 - clamp(c.x / 2.2, -1.1, 1.1) * 1.25 + Math.sin(t * 5) * .16) * dt; a = clamp(a, -.45, .45); v.rotation.z = -a; v.position.y = FY + Math.abs(a) * .8; if (Math.abs(a) < .15) p += dt / 1.25; else p = Math.max(0, p - dt * .2); if (Math.random() < Math.abs(a) * .3) tone(700, .04, 'triangle', .06); S.prog = clamp(p, 0, 1); return p >= 1; },
    hint: () => { const side = a > 0 ? 1 : -1, y = V(v, 0, 2, 0).y; return { x: Math.sin(a) * 6.5, y, wide: 1, still: 1, g: 'push', at: { x: side * 2.7, y }, dir: -side, always: 1, say: Math.abs(a) < .15 ? 'Steady|...' : 'Push|this side', side }; } };
});

game('record', 'warm', 'desk', g => {
  mug(-5.3, -2, 0xf2a08c, g); pot(5.4, -2.4, 0x7fb8b0, g, .9); const b = group(0, -.3, 0, g); b.rotation.x = .8; box(8.8, 1.1, 6.6, 0xc08a66, 0, -1.1, 0, b, .28); box(8.3, .16, 6.1, 0xe3b488, 0, -.02, 0, b, .07); const pl = group(-1.1, .14, 0, b); cyl(2.65, .1, 0xc9b8a8, 0, 0, 0, pl, 2.65, 44); cyl(2.5, .14, 0x5a4660, 0, .04, 0, pl, 2.5, 44); for (const r of [2.2, 1.85, 1.5]) ring(r, .025, 0x7d6885, 0, .19, 0, pl).rotation.x = Math.PI / 2; cyl(.95, .06, 0xf28b78, 0, .16, 0, pl); cyl(.7, .07, 0xfbe0cc, 0, .16, 0, pl); ball(.12, 0xf6c65c, 0, .26, 0, pl); for (const s of [0, 3.14]) { const q = group(0, .19, 0, pl); q.rotation.y = s; for (const k of [-.12, 0, .12]) { const z = box(.09, .02, 1.1, 0x8b7490, k * 1.8, 0, 1.75, q, .01); z.rotation.y = k; } }
  const pv = group(3, .5, -2.1, b); cyl(.55, .55, 0xfff3df, 0, -.45, 0, pv); cyl(.35, .3, 0xf6c65c, 0, .05, 0, pv); box(.26, .22, 4, 0xfff3df, 0, 0, 1.9, pv, .1); const tipO = group(0, 0, 3.8, pv); box(.68, .36, .95, 0xef7a68, 0, -.12, .1, tipO, .14); const st = group(3.1, .12, 2.35, b); cyl(.62, .2, 0x8b7490, 0, 0, 0, st); const cap = cyl(.48, .3, 0x8fd69a, 0, .1, 0, st); let a, held, done, sp;
  return { begin() { a = .72; held = false; done = 0; sp = 1; cap.position.y = .28; },
    step(dt, c) { const t = K.clock(); sp = done > 1 ? sp * .9 : 1; pl.rotation.y = done ? pl.rotation.y - dt * 4 * sp : -(t % .5) * 3; const tip = V(tipO), o = V(pv);
      if (!done) { if (c.hit && dist(c, tip) < 1.6) { held = true; tick(500); } if (!c.down) held = false; if (held) { a = lerp(a, clamp(Math.atan2(o.x - c.x, o.y - c.y), 0, .9), .3); if (a < .07) { a = 0; done = 1; held = false; tone(300, .1, 'triangle', .2); } } else a = lerp(a, .72 + (t % .5) * .06, .1); if (Math.random() < .04) spark(-1, 1.5, '#a183bd', 1); }
      else if (c.hit && dist(c, V(st)) < 1.2) { done = 2; cap.position.y = .16; tick(700); } pv.rotation.y = -a; S.prog = done ? done * .5 : .5 - a * .6; return done > 1 && sp < .5; },
    hint() { if (done) return { ...V(st), tap: 1, g: 'tap', say: 'Tap|stop', hi: st }; const o = V(pv); return held ? { x: o.x + .5, y: o.y - 3, hold: 1, hi: tipO } : { ...V(tipO), hold: 1, g: 'drag', to: { x: o.x + .2, y: V(tipO).y + .5 }, say: 'Drag|the needle off', hi: pv }; } };
});

game('printer', 'warm', 'desk', g => {
  mug(-5, -1.4, 0xf2a08c, g); books(5, -1.6, g, -.2); frame(-3.8, 2.6, 1.9, 1.5, 0xfff3df, hill, g); const pr = group(0, FY, -1.4, g); box(6.7, 3, 4, 0xfff3df, 0, 0, 0, pr, .4); box(5.9, .5, 2.6, 0x8b7490, 0, 2.85, -.3, pr, .18); { const t = box(4.4, 1.8, .16, 0xffffff, 0, 3.2, -1.1, pr, .05); t.rotation.x = -.25; } box(5.2, .62, .2, 0x5a4660, 0, 1.25, 1.95, pr, .1); const L = [0xef7a68, 0xf6c65c, 0x8fd69a].map((c, i) => ball(.17, c, 1.7 + i * .48, 2.4, 2.02, pr)); for (const x of [-1.1, -2.3]) ball(.13, 0x5a4660, x, 2.42, 2.02, pr); ring(.22, .05, 0x5a4660, -1.7, 2.36, 2.02, pr, Math.PI).rotation.z = Math.PI;
  const ts = [r => { r('#ef7a68', 26, 14, 44, 34); r('#ef7a68', 26, 6, 10, 10); r('#ef7a68', 60, 6, 10, 10); r('#5a4660', 38, 26, 5, 6); r('#5a4660', 54, 26, 5, 6); r('#fff', 45, 36, 7, 4); }, r => { for (let i = 0; i < 6; i++) r(['#ef7a68', '#f6b45c', '#f6d97c', '#8fd69a', '#7fb8d0', '#a183bd'][i], 16 + i * 11, 10, 11, 46); }, r => { for (let i = 0; i < 5; i++) r('#dccdbb', 12, 10 + i * 10, 72 - i * 11, 4); }, r => { r('#f6c65c', 36, 12, 24, 40); r('#f6c65c', 28, 20, 40, 24); r('#5a4660', 40, 26, 4, 5); r('#5a4660', 53, 26, 4, 5); r('#5a4660', 42, 36, 13, 3); }].map(f => paint(96, 76, r => { r('#fffdf8', 0, 0, 96, 76); r('#efe3d2', 0, 73, 96, 3); f(r); }));
  const pg = group(0, 0, 0, g); pg.rotation.x = -TILT; const sheet = plate(ts[0], 4.2, 3.32, 0, 0, .04, pg); box(4.2, 3.32, .06, 0xffffff, 0, -1.66, 0, pg, .02); const slot = { x: 0, y: -.75 }; let n, out, held, x, y, fly;
  return { begin() { n = 0; out = 0; held = false; fly = 0; x = 0; y = -1; pg.rotation.z = 0; sheet.material.map = ts[0]; },
    step(dt, c) { const b = K.clock(); pr.position.y = FY + Math.abs(Math.sin(b * 24)) * .05; L.forEach((l, i) => l.scale.setScalar((b * 5 + i | 0) % 3 ? 1 : 1.35)); if (fly > 0) { fly += dt; y -= dt * 22; x += dt * (n % 2 ? 14 : -14); pg.rotation.z += dt * 5; if (fly > .22) { fly = 0; out = 0; pg.rotation.z = 0; sheet.material.map = ts[n % 4]; } } else if (!held) { out = Math.min(1, out + dt * 3.4); x = 0; y = slot.y - out * 1.7; }
      if (c.hit && !fly && out > .25 && Math.abs(c.x - x) < 2.4 && Math.abs(c.y - y) < 2) { held = true; hiss(.08, 2500, .2); } if (held) { x = lerp(x, c.x * .8, .5); y = lerp(y, Math.min(c.y, slot.y - 1.2), .5); if (y < slot.y - 2.7 || Math.abs(x) > 2.2) { held = false; fly = .01; n++; hiss(.2, 1600, .3); tick(450 + n * 90); } else if (!c.down) held = false; }
      pg.position.copy(at(x, y, 1.6)); S.prog = n / 4; return n >= 4; },
    hint: () => held ? { x: .2, y: -4.5, hold: 1, hi: pg } : { x, y: y - .1, hold: out > .4 && !fly ? 1 : 0, g: 'drag', to: { x: 0, y: -4.4 }, say: n ? `${4 - n} more|` : 'Yank|it down', hi: pg, off: !!fly } };
});

game('mouse', 'warm', 'wood', g => {
  const H = [-3.6, 0, 3.6]; for (const x of H) { for (const [r, c, z] of [[1.3, 0xd39a6a, -3.68], [1.05, 0x5a4056, -3.6]]) { const d = disc(r, .1, c, x, FY + 1.05, z, g); d.castShadow = false; box(r * 2, 1.05, .1, c, x, FY, z, g, .02); } } frame(-1.8, 2.7, 2, 1.4, 0x8a5a4a, hill, g); pot(5.5, -2.3, 0xe58a7a, g, .8);
  const m = group(0, FY, 0, g), F = 0xb9aec6; ball(.85, F, 0, .8, 0, m, .95, .95, 1.1); ball(.55, 0xe4dcea, 0, .6, .5, m, 1, .9, .8); const h = group(0, 1.45, .35, m); ball(.7, F, 0, 0, 0, h, 1.05, .92, .95); for (const s of [-1, 1]) { ball(.48, F, s * .62, .6, -.1, h, 1, 1, .4); ball(.34, 0xf7b7b0, s * .62, .6, .08, h, 1, 1, .3); ball(.12, 0x4a3550, s * .27, .1, .62, h); ball(.045, 0xffffff, s * .27 - .04, .16, .73, h); ball(.13, 0xf7b7b0, s * .45, -.12, .56, h, 1, .6, .4); ball(.2, 0xf7b7b0, s * .4, -.75, .55, h, 1, .8, 1); } ball(.11, 0xf28b78, 0, -.05, .72, h); for (const s of [-.07, .07]) box(.12, .2, .05, 0xffffff, s, -.36, .66, h, .02);
  const ch = group(1.8, FY, 1.6, g); { const c = mesh(new THREE.CylinderGeometry(1, 1, .7, 3), 0xf9d264, 0, .35, 0, ch); for (const [x, z] of [[-.2, .5], [.3, .5]]) ball(.13, 0xe5ae3e, x, .4, z, ch); } let i, t, n, z;
  return { begin() { i = 1; t = 0; n = 0; z = 0; },
    step(dt, c) { t += dt; const up = t < 1.1; if (t > 1.32) { t = 0; i = (i + 1 + (Math.random() * 2 | 0)) % 3; tone(2700, .06, 'sine', .08, 0, 3400); } z = lerp(z, up ? 1 : 0, .22); m.position.set(H[i], FY, lerp(-6, -1.9, z)); m.visible = z > .12; h.rotation.y = Math.sin(K.clock() * 5) * .25; h.position.y = 1.45 + Math.sin(K.clock() * 14) * .04; if (c.hit) { const p = V(m, 0, 1.2, 0); if (z > .4 && dist(c, p) < 1.8) { n++; t = 1.1; tick(600 + n * 200); spark(p.x, p.y + .8, '#ffd94a', 2); tone(3200, .15, 'sine', .1, 0, 2000); } } S.prog = n / 2; return n >= 2; },
    hint: () => ({ x: H[i], y: V(m, 0, 1.2, 0).y, tap: z > .5 ? 1 : 0, g: 'tap', say: n ? 'Once more!|' : 'Pounce|on it!', hi: m, up: 1.6 }) };
}, 1);

/* ───────────── Running one ───────────── */
let cur = null, lit2 = null;
const setHi = (o, on) => o && o.traverse(q => on ? q.layers.enable(2) : q.layers.disable(2));
const api = {
  scene, cam, pawModel: paw, S: null, ids: Object.keys(list), hint: () => cur.hint(), get hi() { return lit2; },
  open(id) {
    const d = list[id]; if (!d.g) { d.g = group(0, 0, 0, scene); backdrop(d.g, d.wall, d.top, d.trim); d.run = d.build(d.g); softenAll(d.g); }
    for (const k in list) if (list[k].g) list[k].g.visible = k === id;
    S = api.S = { prog: 0 }; cur = d.run; cur.begin(); api.step(0, { x: 0, y: -2.5, dx: 0, dy: 0 });
  },
  again() { S.prog = 0; cur.begin(); cur.step(0, { x: 0, y: -4, dx: 0, dy: 0 }); },
  step(dt, c) { return cur.step(dt, c); },
  highlight(o) { if (o === lit2) return; setHi(lit2, false); setHi(lit2 = o || null, true); },
  light(s, h, night) { sun.color.set(0xfff4e0).lerp(s.color, .22); hemi.color.set(0xfffaf0).lerp(h.color, .25); },
  paw(c, sq) { paw.position.copy(dir).multiplyScalar(22).addScaledVector(U, c.y); paw.position.x += c.x; pawIn.scale.set(.9 + sq * .07, .9 - sq * .08, .9); pawIn.position.y = -.38 + (1 - sq) * -.28; }
};
return api;
};
