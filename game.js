{
'use strict';
const $ = id => document.getElementById(id);
const RX = 22, RZ = 15, WALL = 5;                       // room size in world units
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 1 && !matchMedia('(any-pointer:fine)').matches;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // stable art
const pick = a => a[Math.random() * a.length | 0];

/* ───────────── Renderer: the scene is drawn small, then outlined per pixel ───────────── */
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
const scene = new THREE.Scene();
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 100);
const ELEV = 41 * Math.PI / 180;
const camDir = new THREE.Vector3(Math.SQRT1_2 * Math.cos(ELEV), Math.sin(ELEV), Math.SQRT1_2 * Math.cos(ELEV));
cam.position.copy(camDir).multiplyScalar(50); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
const camR = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
const camU = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);

const rtColor = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType });
rtColor.depthTexture = new THREE.DepthTexture(4, 4);
const rtNormal = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const rtHi = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), hiMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
const normalMat = new THREE.MeshNormalMaterial();
const post = new THREE.ShaderMaterial({
  uniforms: {
    tC: { value: rtColor.texture }, tD: { value: rtColor.depthTexture }, tN: { value: rtNormal.texture },
    res: { value: new THREE.Vector2() }, tH: { value: null }, near: { value: 0 }, dim: { value: 0 }, pulse: { value: 0 }, rect: { value: new THREE.Vector4(0, 0, 1, 1) }, time: { value: 0 },
    top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, cloud: { value: new THREE.Color() }
  },
  vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `
  uniform sampler2D tC,tD,tN,tH; uniform vec2 res; uniform float near,dim,pulse; uniform vec4 rect; uniform float time; uniform vec3 top,bot,cloud;
  float D(vec2 o){return texture2D(tD,(gl_FragCoord.xy+o)/res).r*99.;}
  vec3 N(vec2 o){return texture2D(tN,(gl_FragCoord.xy+o)/res).rgb*2.-1.;}
  float bayer(vec2 p){p=mod(floor(p),4.);vec2 a=mod(p,2.),b=floor(p/2.);
    float q=2.*a.x+3.*a.y-4.*a.x*a.y, r=2.*b.x+3.*b.y-4.*b.x*b.y; return (4.*q+r+.5)/16.;}
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float nE(vec2 o,float d,vec3 nn){ float dd=D(o)-d; vec3 m=N(o); float b=dot(nn-m,vec3(1.));
    return clamp(smoothstep(-.01,.01,b),0.,1.)*clamp(sign(dd*.25+.0025),0.,1.)*(1.-dot(nn,m)); }
  void main(){
    float d=D(vec2(0.)); vec2 p=gl_FragCoord.xy; vec3 c;
    if(d>98.5){
      float g=p.y/res.y; g=floor(g*9.+bayer(p))/9.; c=mix(bot,top,clamp(g,0.,1.));
      vec2 q=vec2(p.x+floor(time*5.),p.y*2.1)/95.;
      float k=n(q)*.6+n(q*2.3+9.)*.28+n(q*5.+3.)*.12;
      if(k>.6) c=mix(c,cloud,k>.67?.75:(bayer(p)<.6?.45:.3));
      float e=min(min(D(vec2(1,0)),D(vec2(-1,0))),min(D(vec2(0,1)),D(vec2(0,-1))));
      if(e<98.) c=vec3(.23,.13,.25);
      if(dim>0.) c=mix(c,vec3(.24,.14,.28),dim);
      gl_FragColor=vec4(c,1.); return;
    }
    c=pow(max(texture2D(tC,p/res).rgb,0.),vec3(1./2.2));
    float s=0.; s+=clamp(D(vec2(1,0))-d,0.,1.); s+=clamp(D(vec2(-1,0))-d,0.,1.); s+=clamp(D(vec2(0,1))-d,0.,1.); s+=clamp(D(vec2(0,-1))-d,0.,1.);
    float o=smoothstep(.24,.42,s);
    vec3 nn=N(vec2(0.)); float ne=nE(vec2(1,0),d,nn)+nE(vec2(-1,0),d,nn)+nE(vec2(0,1),d,nn)+nE(vec2(0,-1),d,nn);
    vec3 ol=c*c*vec3(.5,.36,.52);
    c = o>.3 ? mix(c,ol,.35+.6*o) : c*(1.+.2*step(.12,ne));
    if(near>.5){
      if(o>.3) c=mix(c,vec3(.33,.19,.32),.72);                       // one soft plum line round every shape
      vec2 q=(p-rect.xy)/rect.zw; float b=bayer(p);
      float l=1.-length((q-vec2(.36,.62))*vec2(1.05,1.15))*1.05; l=(floor(clamp(l,0.,1.)*6.+b))/6.;
      c*=mix(vec3(.84,.78,.88),vec3(1.05,1.05,1.),l);                // lamplight pool, dithered into plum corners
      float sl=q.x*1.25+q.y*.62; float bm=(step(.60,sl)*step(sl,.80)+step(.86,sl)*step(sl,.96));
      if(bm>.5&&b<.55) c=mix(c,vec3(1.,.95,.78),.11);                  // sun through a window
      float hs=texture2D(tH,p/res).r, ho=0.; if(hs<.5) for(int i=0;i<8;i++){float a=float(i)*.7854; ho=max(ho,texture2D(tH,(p+vec2(cos(a),sin(a))*2.2)/res).r);}
      if(d<34.){} else if(ho>.5) c=mix(vec3(1.,.80,.26),vec3(1.,.96,.74),pulse); else if(hs>.5) c=mix(c,vec3(1.,.97,.85),.05+.11*pulse);
    }
    c=floor(c*30.+.5)/30.;
    if(dim>0.) c=mix(c,vec3(.24,.14,.28),dim*(.86+.14*bayer(p)));
    gl_FragColor=vec4(c,1.);
  }`, depthTest: false, depthWrite: false
});
const postScene = new THREE.Scene(), postCam = new THREE.Camera();
const tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post); tri.frustumCulled = false; postScene.add(tri);

const win = { x: 0, y: 0, w: 4, h: 4, cx: 2, cy: 2 };        // the close-up's window, in canvas pixels from the top left
let slow = 0;                                            // goes to 1 on phones that can't keep up: slightly bigger pixels
let mppu = 40, iw = 4, ih = 4, scl = 2, ppu = 16, follow = false;
const mid = new THREE.Vector3(), look = new THREE.Vector3();
const fx = $('fx').getContext('2d');
function resize() {
  const dpr = window.devicePixelRatio || 1, W = $('stage').clientWidth, H = $('stage').clientHeight;
  if (!W || !H) return;
  scl = Math.max(2, Math.round(Math.sqrt(W * H) * dpr / (touch ? 600 : 640))) + slow;
  iw = Math.ceil(W * dpr / scl); ih = Math.ceil(H * dpr / scl);
  renderer.setSize(iw, ih, false); rtColor.setSize(iw, ih); rtNormal.setSize(iw, ih); rtHi.setSize(iw, ih);
  $('fx').width = iw; $('fx').height = ih;
  for (const c of [$('gl'), $('fx')]) { c.style.width = iw * scl / dpr + 'px'; c.style.height = ih * scl / dpr + 'px'; }
  post.uniforms.res.value.set(iw, ih);
  let r0 = 1e9, r1 = -1e9, u0 = 1e9, u1 = -1e9; const v = new THREE.Vector3();
  for (const x of [-.3, RX]) for (const z of [-.3, RZ]) for (const y of [-.6, WALL]) {
    if (y > 0 && x > 0 && z > 0) continue;
    v.set(x, y, z); const r = v.dot(camR), u = v.dot(camU);
    r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u);
  }
  ppu = Math.min(iw / (r1 - r0 + .8), ih / (u1 - u0 + .8));
  const min = (H < 520 && W > H ? 15 : 23) * dpr / scl; follow = ppu < min; if (follow) ppu = min;
  mid.copy(camR).multiplyScalar((r0 + r1) / 2).addScaledVector(camU, (u0 + u1) / 2);
  { const k = dpr / scl, cs = getComputedStyle($('safe')), sf = q => parseFloat(cs['padding' + q]) || 0, short = H < 520 && W > H, small = W < 760; document.body.classList.toggle('short', short);
    const m = short ? 142 + Math.max(sf('Left'), sf('Right')) : small ? 14 : 24, y0 = (short ? 16 : (small ? 98 : 118) + sf('Top')) * k, y1 = ih - (short ? 22 : (small ? 78 : 84) + sf('Bottom')) * k;
    win.h = Math.max(60, y1 - y0); win.w = Math.min(iw - m * 2 * k, win.h * 1.6); if (win.h > win.w * 1.25) { const h = win.w * 1.25; win.y = y0 + (win.h - h) * .4; win.h = h; } else win.y = y0; win.x = (iw - win.w) / 2;
    for (const q in win) win[q] = Math.round(win[q]); win.cx = win.x + win.w / 2; win.cy = win.y + win.h / 2; }
  mppu = Math.min(win.h / 9.7, win.w / 11.4); Object.assign(mini.cam, { left: -win.cx / mppu, right: (iw - win.cx) / mppu, top: win.cy / mppu, bottom: -(ih - win.cy) / mppu }); mini.cam.updateProjectionMatrix();
  cam.left = -iw / ppu / 2; cam.right = iw / ppu / 2; cam.top = ih / ppu / 2; cam.bottom = -ih / ppu / 2;
  cam.updateProjectionMatrix();
}


/* ───────────── Materials and modelling helpers ───────────── */
const ramp = new THREE.DataTexture(new Uint8Array([120, 168, 214, 255]), 4, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const vcMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
const mats = {};
const toon = c => mats[c] || (mats[c] = new THREE.MeshToonMaterial({ color: c, gradientMap: ramp }));
function mesh(geo, color, x, y, z, parent) {
  const m = new THREE.Mesh(geo, toon(color)); m.position.set(x, y, z); m.userData.c = color;
  m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}
const box = (w, h, d, c, x, y, z, p) => mesh(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, p);
const cyl = (r, h, c, x, y, z, p, r2 = r, n = 12) => mesh(new THREE.CylinderGeometry(r2, r, h, n), c, x, y + h / 2, z, p);
const ball = (r, c, x, y, z, p, sx = 1, sy = 1, sz = 1) => { const m = mesh(new THREE.SphereGeometry(r, 12, 9), c, x, y, z, p); m.scale.set(sx, sy, sz); return m; };
const group = (x, y, z, p = scene) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
// Unlit extras (light, glows) live on layer 1, so they never get outlines.
function glow(geo, color, op, x, y, z, p, add = true) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
  m.position.set(x, y, z); m.layers.set(1); p.add(m); return m;
}
const lit = (geo, color, x, y, z, p) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color })); m.position.set(x, y, z); p.add(m); return m; };
// Folds every plain-coloured mesh under a group into one draw call.
function bake(g) {
  g.updateMatrixWorld(true);
  const inv = g.matrixWorld.clone().invert(), P = [], N = [], C = [], gone = [], col = new THREE.Color();
  g.traverse(m => {
    if (!m.isMesh || m.userData.c === undefined) return;
    const q = m.geometry.toNonIndexed(); q.applyMatrix4(inv.clone().multiply(m.matrixWorld)); col.set(m.userData.c);
    for (const v of q.attributes.position.array) P.push(v);
    for (const v of q.attributes.normal.array) N.push(v);
    for (let i = 0; i < q.attributes.position.count; i++) C.push(col.r, col.g, col.b);
    gone.push(m);
  });
  gone.forEach(m => m.removeFromParent());
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  b.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  b.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const m = new THREE.Mesh(b, vcMat); m.castShadow = m.receiveShadow = true; g.add(m); return g;
}
function paint(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const r = (col, x, y, a, b) => { g.fillStyle = col; g.fillRect(x | 0, y | 0, a, b); }; fn(r, g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}
const texMat = t => new THREE.MeshToonMaterial({ map: t, gradientMap: ramp });
function flat(t, w, d, x, y, z, p) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), texMat(t)); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; p.add(m); return m; }
function pic(t, w, h, x, y, z, p) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), texMat(t)); m.position.set(x, y, z); m.receiveShadow = true; p.add(m); return m; }
const solids = [];                                       // floor collision, [x0,z0,x1,z1]
const solid = (x0, z0, x1, z1) => solids.push([x0, z0, x1, z1]);

/* ───────────── The apartment ───────────── */
const S = group(0, 0, 0);                                // everything that never moves
const PX = 16;                                           // painted texels per world unit
// Floor: honey planks, kitchen checker, soft dark edge under the walls
flat(paint(RX * PX, RZ * PX, r => {
  const wood = ['#d39a62', '#cb9059', '#d9a36c', '#c58850', '#cf955e'];
  for (let row = 0; row < RZ * PX / 10; row++) {
    let x = -(rnd() * 40 | 0);
    while (x < RX * PX) {
      const w = 34 + rnd() * 46 | 0, c = wood[rnd() * 5 | 0]; r(c, x, row * 10, w, 10);
      r('#a96b3d', x, row * 10 + 9, w, 1); r('#a96b3d', x + w - 1, row * 10, 1, 10); r('#e3b27c', x, row * 10, w - 1, 1);
      for (let i = 0; i < 3; i++) r('#bd7f49', x + rnd() * w, row * 10 + 2 + rnd() * 6, 5 + rnd() * 12, 1);
      if (rnd() < .18) r('#9c6137', x + rnd() * w, row * 10 + 4, 3, 2);
      x += w;
    }
  }
  const kx = 14 * PX;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 7; j++) {
    const c = (i + j) % 2; r(c ? '#f3e3c3' : '#6fa9a0', kx + i * 16, j * 16, 16, 16); r(c ? '#dcc59c' : '#578f88', kx + i * 16, j * 16 + 15, 16, 1); r(c ? '#dcc59c' : '#578f88', kx + i * 16 + 15, j * 16, 1, 16);
    r(c ? '#fff6e0' : '#86bdb2', kx + i * 16 + 2, j * 16 + 2, 4, 1);
  }
  r('#8a5631', kx - 2, 0, 3, 113); r('#8a5631', kx - 2, 111, 200, 3);
  r('rgba(70,30,60,.28)', 0, 0, RX * PX, 4); r('rgba(70,30,60,.16)', 0, 4, RX * PX, 6); r('rgba(70,30,60,.28)', 0, 0, 4, RZ * PX); r('rgba(70,30,60,.16)', 4, 0, 6, RZ * PX);
}), RX, RZ, RX / 2, 0, RZ / 2, scene);
box(RX + .3, .6, RZ + .3, 0x8a5638, RX / 2 - .15, -.62, RZ / 2 - .15, S);
box(RX, .1, .14, 0xb98155, RX / 2, -.03, RZ - .07, S); box(.14, .1, RZ, 0xb98155, RX - .07, -.03, RZ / 2, S);

// Walls: one painted texture each, cut around the front door
function wallPaint(len, zones) {
  return paint(len * PX, WALL * PX, r => {
    const H = WALL * PX;
    for (const [a, b, kind] of zones) {
      const x0 = a * PX, w = (b - a) * PX;
      if (kind === 'bed') {
        r('#3f7f86', x0, 0, w, H);
        for (let i = 0; i < w; i += 12) for (let j = 4; j < H - 22; j += 12) { const o = (j / 12 | 0) % 2 * 6; r('#5b9c9c', x0 + i + o, j, 2, 2); r('#5b9c9c', x0 + i + o - 1, j + 2, 4, 1); r('#326b74', x0 + i + o, j + 3, 2, 2); }
      } else if (kind === 'warm') {
        r('#f0cf9c', x0, 0, w, H); for (let i = 0; i < w; i += 14) { r('#e8c089', x0 + i, 0, 6, H); r('#f7ddb2', x0 + i + 6, 0, 1, H); }
      } else {
        r('#f2dcb8', x0, 0, w, H);
        for (let j = 18; j < H - 16; j += 7) for (let i = -((j / 7 | 0) % 2) * 7; i < w; i += 14) { const X = Math.max(x0, x0 + i); r(rnd() < .12 ? '#cfe6da' : '#fff5e2', X, j, Math.min(13, x0 + w - X, i + 13), 6); }
        r('#c98d5d', x0, 15, w, 3);
      }
      if (kind !== 'kit') { r('#f9ead0', x0, H - 20, w, 20); r('#c9a27a', x0, H - 21, w, 1); r('#fffaf0', x0, H - 19, w, 1); for (let i = 6; i < w; i += 14) r('#e3cba6', x0 + i, H - 17, 1, 13); }
      if (a) { r('#fbeccf', x0 - 2, 0, 4, H); r('#c9a27a', x0 + 2, 0, 1, H); }
    }
    r('#c79a70', 0, H - 4, len * PX, 4); r('#fff3dc', 0, 0, len * PX, 3); r('#c9a27a', 0, 3, len * PX, 1);
  });
}
function wallPiece(mat, len, a0, a1, y0, y1, side) {
  const g = new THREE.PlaneGeometry(a1 - a0, y1 - y0), uv = g.attributes.uv;
  const u = a => side ? a / len : a / len;
  for (let i = 0; i < 4; i++) { const k = uv.getX(i), v = uv.getY(i); uv.setXY(i, u(side ? lerp(a1, a0, k) : lerp(a0, a1, k)), lerp(y0, y1, v) / WALL); }
  const m = new THREE.Mesh(g, mat), c = (a0 + a1) / 2, y = (y0 + y1) / 2;
  if (side) { m.rotation.y = Math.PI / 2; m.position.set(0, y, c); } else m.position.set(c, y, 0);
  m.receiveShadow = true; scene.add(m);
}
const DOOR = [12.2, 14, 3.7];
const wA = texMat(wallPaint(RX, [[0, 7.9, 'bed'], [7.9, 14, 'warm'], [14, RX, 'kit']])); wallPiece(wA, RX, 0, RX, 0, WALL, 0);
const wB = texMat(wallPaint(RZ, [[0, 5.9, 'bed'], [5.9, RZ, 'warm']]));
wallPiece(wB, RZ, 0, DOOR[0], 0, WALL, 1); wallPiece(wB, RZ, DOOR[1], RZ, 0, WALL, 1); wallPiece(wB, RZ, DOOR[0], DOOR[1], DOOR[2], WALL, 1);
const cap = (w, h, d, x, y, z) => { const m = box(w, h, d, 0xfff0d2, x, y, z, S); return m; };
cap(RX + .32, .16, .32, RX / 2 - .16, WALL, -.16); cap(.32, .16, RZ, -.16, WALL, RZ / 2);
box(RX, WALL, .28, 0x7b4b52, RX / 2, 0, -.17, S); 
for (const [a, b] of [[-.3, DOOR[0]], [DOOR[1], RZ]]) box(.28, WALL, b - a, 0x7b4b52, -.17, 0, (a + b) / 2, S);
box(.28, WALL - DOOR[2], 1.8, 0x7b4b52, -.17, DOOR[2], 13.1, S);
// hallway glimpsed behind the door
box(1.6, .1, 1.9, 0x9a5c55, -1, -.1, 13.1, S); box(.1, 3.8, 2, 0xd9a07a, -1.8, 0, 13.1, S); box(1.6, 3.8, .1, 0xc08463, -1, 0, 12.1, S);

/* Bedroom */
const wood1 = 0x9c5a3c, wood2 = 0x7c4433, cream = 0xffefd2;
flat(paint(96, 88, r => { r('#e9b44c', 0, 0, 96, 88); r('#fff1cf', 3, 3, 90, 82); r('#e8795a', 6, 6, 84, 76); for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) { r('#fff1cf', 12 + i * 12, 12 + j * 12, 4, 4); r('#c9543f', 13 + i * 12, 13 + j * 12, 2, 2); } }), 6.2, 5, 4, .02, 4, scene);
box(3.9, .55, 5.1, wood1, 4, .12, 2.75, S); box(4.1, 2.3, .28, wood1, 4, 0, .18, S); box(3.5, 1.5, .1, 0xc77f52, 4, .6, .36, S);
for (const x of [2.2, 5.8]) { box(.28, 2.6, .34, wood2, x, 0, .2, S); box(.28, .95, .28, wood2, x, 0, 5.2, S); ball(.17, 0xe9b44c, x, 2.7, .2, S); }
box(3.7, .45, 4.9, cream, 4, .62, 2.75, S);
for (const [x, c] of [[3.05, 0xf7d9c0], [4.95, 0xffffff]]) { const p = ball(.72, c, x, 1.18, .95, S, 1.15, .32, .72); p.rotation.x = .25; }
solid(2, 0, 6, 5.2);
function nightstand(x) { box(1.1, 1.1, 1, wood1, x, .1, .65, S); box(1.24, .12, 1.14, 0xc77f52, x, 1.2, .67, S); box(.9, .38, .05, 0xc77f52, x, .72, 1.17, S); box(.9, .38, .05, 0xc77f52, x, .24, 1.17, S); ball(.06, 0xe9b44c, x, .9, 1.22, S); ball(.06, 0xe9b44c, x, .42, 1.22, S); solid(x - .6, 0, x + .6, 1.25); }
nightstand(1.15); nightstand(6.95);
// string lights over the bed
const bulbs = [];
for (let i = 0; i < 15; i++) { const k = i / 14, x = .6 + k * 6.9, y = 4.35 - Math.abs(Math.sin(k * Math.PI * 3)) * .5; bulbs.push(lit(new THREE.SphereGeometry(.09, 6, 5), 0xffe08a, x, y, .12, scene)); if (i < 14) box(.5, .03, .03, 0x2c4b52, x + .25, y + .04, .06, S); }
const lampG = group(7.15, 1.32, .5); cyl(.16, .08, 0xe9b44c, 0, 0, 0, lampG); cyl(.05, .5, 0xe9b44c, 0, 0, 0, lampG); cyl(.36, .45, 0xffd98a, 0, .42, 0, lampG, .22); bake(lampG);

/* Desk nook */
box(3.7, .14, 1.7, 0xd18b56, 10.5, 1.5, 1, S); for (const x of [8.8, 12.2]) for (const z of [.3, 1.7]) box(.14, 1.5, .14, wood2, x, 0, z, S);
box(1, 1.1, 1.4, wood1, 11.7, .35, .95, S); for (const y of [.45, .8, 1.15]) box(.85, .26, .05, 0xc77f52, 11.7, y, 1.67, S);
solid(8.65, 0, 12.35, 1.85);
const pcScreen = new THREE.MeshBasicMaterial({ color: 0x27414a });
box(1.5, .95, .1, 0x33283f, 10, 1.95, .55, S); box(.2, .4, .15, 0x33283f, 10, 1.6, .5, S); box(.7, .06, .4, 0x33283f, 10, 1.64, .55, S);
{ const m = new THREE.Mesh(new THREE.PlaneGeometry(1.34, .8), pcScreen); m.position.set(10, 2.42, .61); scene.add(m); }
box(1, .06, .34, 0xf2e3c4, 10, 1.64, 1.2, S); for (let i = 0; i < 4; i++) box(.18, .03, .22, 0x8fb8b0, 9.64 + i * .24, 1.69, 1.2, S); box(.16, .07, .24, 0xef5b4c, 10.75, 1.64, 1.22, S);
box(.5, .1, .7, 0x2f8f8b, 11.7, 1.64, .9, S).rotation.y = .2; box(.46, .1, .66, 0xe9b44c, 11.7, 1.74, .9, S).rotation.y = -.1; cyl(.13, .26, 0xef5b4c, 9.05, 1.64, 1.25, S); cyl(.12, .3, 0x35506b, 8.95, 1.64, .5, S); for (let i = 0; i < 3; i++) box(.03, .34, .03, [0xe9b44c, 0xef5b4c, 0xffffff][i], 8.9 + i * .06, 1.85, .5, S);
{ const c = group(10.2, 0, 2.75, S); c.rotation.y = .5; cyl(.5, .08, 0x33283f, 0, .06, 0, c, .5, 5); cyl(.07, .8, 0x33283f, 0, .1, 0, c); box(1, .2, 1, 0xef5b4c, 0, .85, 0, c); box(.95, 1, .16, 0xef5b4c, 0, 1.2, .48, c); box(.7, .7, .06, 0xff8570, 0, 1.35, .58, c); solid(9.7, 2.25, 10.7, 3.3); }
// bookshelf
box(1.3, 4, .8, wood2, 13.2, 0, .42, S); solid(12.5, 0, 13.9, .95);
for (let s = 0; s < 5; s++) { box(1.14, .66, .1, 0x5a2f2c, 13.2, .1 + s * .78, .82, S); let x = 12.7; while (x < 13.66) { const w = .08 + rnd() * .09, h = .4 + rnd() * .2; if (rnd() < .88) box(w, h, .12, [0xef5b4c, 0xe9b44c, 0x2f8f8b, 0xfff1d6, 0x6d5b94, 0x7ba35a, 0x35506b][rnd() * 7 | 0], x + w / 2, .12 + s * .78, .88, S); x += w + .012; } }
box(1.4, .1, .9, 0xc77f52, 13.2, 4, .45, S);

/* Kitchen */
const cab = 0x35607a, cab2 = 0x4a7d95, top = 0xf6e6cc, brass = 0xe9b44c;
box(1.6, 3.7, 1.5, 0xe4584c, 14.95, .1, .8, S); box(1.5, 1.15, .08, 0xf4796a, 14.95, 2.55, 1.58, S); box(1.5, 2.2, .08, 0xf4796a, 14.95, .22, 1.58, S); box(.08, .6, .1, cream, 15.5, 2.75, 1.66, S); box(.08, .9, .1, cream, 15.5, 1.3, 1.66, S);
for (const [x, y, c] of [[14.5, 3.2, 0xffe08a], [14.8, 3, 0x8fd0c4], [14.6, 1.9, 0xfff6e0], [15, 1.7, 0xe9b44c]]) box(.22, .26, .02, c, x, y, 1.64, S);
solid(14.05, 0, 15.8, 1.75); solid(15.75, 0, RX, 1.75);
box(4.9, 1.45, 1.5, cab, 18.25, .15, .8, S); box(4.9, .15, 1.3, 0x2a3b4c, 18.25, 0, .75, S);
box(6.2, .14, 1.68, top, 18.9, 1.6, .84, S);
for (const x of [16.1, 16.85]) { box(.66, 1.2, .06, cab2, x, .3, 1.57, S); ball(.05, brass, x + (x < 16.5 ? .22 : -.22), 1.2, 1.63, S); }
for (const x of [19.35, 20.1]) { box(.66, 1.2, .06, cab2, x, .3, 1.57, S); ball(.05, brass, x + (x < 19.6 ? .22 : -.22), 1.2, 1.63, S); }
// stove
box(1.5, 1.6, 1.62, cream, 18.1, .05, .84, S); box(1.2, .75, .06, 0x3a2f3f, 18.1, .35, 1.67, S); box(1.1, .07, .1, brass, 18.1, 1.2, 1.72, S); for (let i = 0; i < 4; i++) ball(.07, 0xef5b4c, 17.6 + i * .33, 1.48, 1.68, S);
box(1.4, .08, 1.4, 0x3a2f3f, 18.1, 1.7, .82, S); for (const [x, z] of [[17.8, .5], [18.45, .5], [17.8, 1.15], [18.45, 1.15]]) cyl(.23, .05, 0x5b4a5c, x, 1.78, z, S);
box(1.5, .3, 1, 0xd9cbb4, 18.1, 3.55, .5, S); box(.7, 1.1, .6, 0xc6b79e, 18.1, 3.85, .32, S);
// sink
box(1.1, .06, .9, 0x9fb4b8, 19.75, 1.72, .85, S); box(.86, .03, .66, 0x5f7a86, 19.75, 1.78, .85, S); cyl(.05, .55, 0xd8e2e0, 19.75, 1.74, .25, S); box(.07, .07, .45, 0xd8e2e0, 19.75, 2.25, .45, S);
for (let i = 0; i < 4; i++) cyl(.2, .03, i % 2 ? 0xffffff : 0x8fd0c4, 20.45, 1.74 + i * .05, .5, S);
// open shelves, jars, hanging pans
for (const [x0, x1, y] of [[15.95, 17.2, 3.1], [19, 21.8, 3.1]]) box(x1 - x0, .09, .55, 0xc77f52, (x0 + x1) / 2, y, .3, S);
[[16.2, 0xe9b44c], [16.55, 0xef5b4c], [16.9, 0x7ba35a], [19.3, 0xfff1d6], [19.65, 0x8fd0c4], [20, 0xef5b4c], [21.1, 0xe9b44c], [21.5, 0xfff1d6]].forEach(([x, c], i) => { cyl(.14, .3 + (i % 3) * .08, c, x, 3.19, .3, S); cyl(.12, .06, wood1, x, 3.49 + (i % 3) * .08, .3, S); });
// island with stools
box(3, 1.3, 1.3, cab, 18.2, .15, 5.6, S); box(3.4, .14, 1.7, 0xd18b56, 18.2, 1.45, 5.6, S); for (const x of [17.2, 18.2, 19.2]) box(.86, 1, .05, cab2, x, .3, 6.27, S); solid(16.5, 4.75, 19.9, 6.45);
for (const x of [17.4, 19]) { cyl(.34, .14, 0xef5b4c, x, 1, 7.05, S); for (const [a, b] of [[-.2, -.2], [.2, -.2], [-.2, .2], [.2, .2]]) box(.07, 1, .07, wood2, x + a, 0, 7.05 + b, S); solid(x - .3, 6.75, x + .3, 7.35); }
cyl(.45, .18, 0xfff1d6, 17.6, 1.59, 5.6, S, .58); for (const [x, z, c] of [[17.45, 5.5, 0xef5b4c], [17.75, 5.5, 0xf2a541], [17.6, 5.8, 0x9dbb4f], [17.6, 5.55, 0xef5b4c]]) ball(.18, c, x, 1.84, z, S);

/* Living room */
flat(paint(110, 90, r => {
  r('#7e2f45', 0, 0, 110, 90); r('#f1c27a', 3, 3, 104, 84); r('#b8434a', 6, 6, 98, 78); r('#fbe6bf', 12, 12, 86, 66); r('#b8434a', 14, 14, 82, 62);
  for (let k = 0; k < 24; k++) { r('#2f7f80', 55 - 24 + k, 45 - k, 49 - 2 * k + 1, 1); r('#2f7f80', 55 - 24 + k, 45 + k, 49 - 2 * k + 1, 1); }
  for (let k = 0; k < 14; k++) { r('#f1c27a', 55 - 14 + k, 45 - k, 29 - 2 * k, 1); r('#f1c27a', 55 - 14 + k, 45 + k, 29 - 2 * k, 1); }
  for (const [x, y] of [[24, 22], [86, 22], [24, 66], [86, 66]]) for (let k = 0; k < 6; k++) { r('#fbe6bf', x - 6 + k, y - k, 13 - 2 * k, 1); r('#fbe6bf', x - 6 + k, y + k, 13 - 2 * k, 1); }
}), 6.4, 5, 4.6, .025, 8.7, scene);
box(1.1, .75, 3.6, wood1, .65, .12, 8.4, S); box(1.2, .1, 3.7, 0xc77f52, .67, .87, 8.4, S); for (const z of [7.2, 8.4, 9.6]) box(.05, .5, 1.05, 0xc77f52, 1.21, .22, z, S); solid(0, 6.6, 1.35, 10.3);
const tvMat = new THREE.MeshBasicMaterial({ color: 0x2b2438 });
box(.16, 1.5, 2.5, 0x33283f, .6, 1.12, 8.3, S); box(.4, .15, 1, 0x33283f, .6, .97, 8.3, S); { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.3), tvMat); m.rotation.y = Math.PI / 2; m.position.set(.69, 1.87, 8.3); scene.add(m); }
// sofa, back to the room
{ const c = 0x2f8a80, d = 0x24706c, l = 0x46a596; box(2, .55, 3.9, d, 6.5, .15, 8.6, S); box(.5, 1.05, 3.9, c, 7.3, .3, 8.6, S); for (const z of [6.75, 10.45]) box(1.9, .85, .42, c, 6.45, .3, z, S); for (const z of [7.75, 9.45]) box(1.35, .28, 1.62, l, 6.3, .68, z, S);
  const p = box(.25, .7, .7, 0xe9b44c, 6.95, .95, 7.4, S); p.rotation.set(0, .3, .35); const q = box(.25, .65, .65, 0xef5b4c, 6.95, .95, 9.8, S); q.rotation.set(0, -.3, .35); box(.56, .05, 1.1, 0xfbe6bf, 7.3, 1.34, 8.8, S); box(.05, .7, 1.1, 0xfbe6bf, 7.57, .67, 8.8, S); for (const z of [8.5, 9.1]) box(.055, .7, .12, 0xef5b4c, 7.575, .67, z, S); solid(5.45, 6.5, 7.65, 10.7); }
// coffee table
box(1.3, .12, 2.2, 0xd18b56, 3.6, .62, 8.6, S); for (const x of [3.1, 4.1]) for (const z of [7.7, 9.5]) box(.12, .62, .12, wood2, x, 0, z, S); solid(2.95, 7.5, 4.25, 9.7);
box(.5, .08, .65, 0x35607a, 3.45, .74, 7.95, S).rotation.y = .3; box(.45, .08, .6, 0xfff1d6, 3.45, .82, 7.95, S).rotation.y = .1; cyl(.13, .24, 0xfff1d6, 3.95, .74, 8.25, S);
const remote = box(.16, .08, .45, 0x33283f, 3.3, .74, 9.25, scene); remote.rotation.y = .4;
// floor lamp and entry
cyl(.35, .08, 0x33283f, 7.2, 0, 11.5, S); cyl(.05, 3, 0x33283f, 7.2, 0, 11.5, S); cyl(.55, .65, 0xffd98a, 7.2, 2.8, 11.5, S, .34); solid(6.9, 11.2, 7.5, 11.8);
flat(paint(30, 34, r => { r('#6b4a3a', 0, 0, 30, 34); r('#8d6549', 2, 2, 26, 30); for (let i = 0; i < 60; i++) r('#7a553f', 3 + rnd() * 23, 3 + rnd() * 27, 2, 1); r('#fff1d6', 12, 13, 6, 6); r('#fff1d6', 9, 9, 3, 3); r('#fff1d6', 13, 7, 4, 4); r('#fff1d6', 18, 9, 3, 3); }), 1.6, 1.8, 1.15, .03, 13.1, scene);
box(.14, DOOR[2] + .15, .2, cream, .02, 0, 12.1, S); box(.14, DOOR[2] + .15, .2, cream, .02, 0, 14.1, S); box(.16, .22, 2.2, cream, .02, DOOR[2], 13.1, S);
box(.1, .14, 1, wood1, .06, 3, 11.35, S); for (const [z, c] of [[11.05, 0xe9b44c], [11.6, 0x35607a]]) { box(.2, 1.25, .5, c, .2, 1.7, z, S); box(.22, .14, .3, wood2, .2, 2.9, z, S); }
box(.7, .1, 1.2, 0xc77f52, .5, .4, 11.35, S); for (const z of [10.85, 11.85]) box(.6, .4, .08, wood2, .5, 0, z, S); box(.4, .18, .16, 0xef5b4c, .55, .5, 11.1, S); box(.4, .18, .16, 0xef5b4c, .55, .5, 11.35, S); solid(0, 10.75, .9, 11.95);

/* Dining, records, cat corner */
flat(paint(80, 80, (r, g) => { g.fillStyle = '#35607a'; g.beginPath(); g.arc(40, 40, 39, 0, 7); g.fill(); for (const [q, c] of [[36, '#fff1d6'], [33, '#4f8aa0'], [24, '#fff1d6'], [22, '#35607a'], [12, '#e9b44c']]) { g.fillStyle = c; g.beginPath(); g.arc(40, 40, q, 0, 7); g.fill(); } }), .01, .01, 0, -.3, 0, scene);
cyl(2.5, .03, 0x35607a, 12.7, 0, 9.7, S, 2.5, 28); cyl(2.25, .035, 0xfff1d6, 12.7, .005, 9.7, S, 2.25, 28); cyl(2.05, .04, 0x4f8aa0, 12.7, .01, 9.7, S, 2.05, 28);
cyl(1.25, .12, 0xd18b56, 12.7, 1.25, 9.7, S, 1.25, 20); cyl(.13, 1.2, wood2, 12.7, .05, 9.7, S); cyl(.55, .1, wood2, 12.7, .05, 9.7, S); solid(11.7, 8.7, 13.7, 10.7);
for (const a of [.4, 2.5, 4.4]) { const c = group(12.7 + Math.cos(a) * 1.75, 0, 9.7 + Math.sin(a) * 1.75, S); c.rotation.y = -a + Math.PI / 2; box(.8, .12, .8, 0xe9b44c, 0, .75, 0, c); box(.8, .8, .1, 0xe9b44c, 0, .87, .38, c); for (const x of [-.32, .32]) for (const z of [-.32, .32]) box(.09, .76, .09, wood2, x, 0, z, c); const p = c.position; solid(p.x - .42, p.z - .42, p.x + .42, p.z + .42); }
cyl(.2, .42, 0x8fd0c4, 12.6, 1.37, 9.6, S, .14); for (const [x, y, z, c] of [[0, .72, 0, 0xef5b4c], [.2, .62, .05, 0xffd98a], [-.18, .64, -.05, 0xffb3a0], [.03, .6, .2, 0xfff6e0]]) { ball(.15, c, 12.6 + x, 1.37 + y, 9.6 + z, S); box(.04, .3, .04, 0x5f8f4a, 12.6 + x * .6, 1.6, 9.6 + z * .6, S); }
box(1.1, 1.15, 2.7, wood1, 21.2, .12, 9.4, S); box(1.2, .1, 2.8, 0xc77f52, 21.2, 1.27, 9.4, S); for (const z of [8.75, 10.05]) box(.05, .85, 1.1, 0xc77f52, 20.62, .26, z, S); solid(20.5, 8, RX, 10.8);
box(.8, .16, .95, 0x7c4433, 21.2, 1.37, 8.8, S); for (let i = 0; i < 6; i++) box(.7, .7, .06, [0xef5b4c, 0x2f8f8b, 0xe9b44c, 0x6d5b94, 0xfff1d6, 0x35607a][i], 21.2, 1.37, 9.75 + i * .12, S).rotation.x = -.12;
// cat tree
{ const r = 0xd8a878, d = 0xf3dcb4; box(2, .16, 1.7, d, 18.6, 0, 12.6, S); cyl(.17, 1.5, r, 18.1, .16, 12.2, S); cyl(.17, 2.7, r, 19.1, .16, 12.9, S); for (let i = 0; i < 6; i++) { cyl(.185, .05, 0xb9834f, 18.1, .3 + i * .22, 12.2, S); cyl(.185, .05, 0xb9834f, 19.1, .3 + i * .4, 12.9, S); } box(1.2, .14, 1.1, 0x2f8f8b, 18.1, 1.62, 12.2, S); cyl(.62, .3, 0x2f8f8b, 19.1, 2.85, 12.9, S, .7); cyl(.55, .06, d, 19.1, 3.12, 12.9, S); box(.03, .6, .03, 0xffffff, 17.6, 1.05, 12.65, S); ball(.11, 0xef5b4c, 17.6, 1, 12.65, S); solid(17.6, 11.75, 19.6, 13.45); }
cyl(.28, .14, 0xef5b4c, 16.3, 0, 13.4, S, .22); cyl(.19, .05, 0x8a5638, 16.3, .11, 13.4, S); cyl(.28, .14, 0x4f8aa0, 15.6, 0, 13.7, S, .22); cyl(.19, .05, 0xbfe8ee, 15.6, .11, 13.7, S);
ball(.17, 0xe9b44c, 14.6, .17, 12.4, S); ball(.13, 0x2f8f8b, 9.6, .13, 6.6, S);
// plants
function plant(x, z, s, pot, kind) {
  const g = group(x, 0, z, S); g.scale.setScalar(s); cyl(.34, .6, pot, 0, 0, 0, g, .44); cyl(.38, .05, 0x5a3a2e, 0, .57, 0, g);
  const G = [0x4f8a4c, 0x6ba655, 0x3d7345];
  if (kind) { for (let i = 0; i < 9; i++) { const a = i * 2.4, l = ball(.3, G[i % 3], Math.cos(a) * (.35 + i % 3 * .14), 1 + i * .17, Math.sin(a) * (.35 + i % 3 * .14), g, 1.25, .22, .8); l.rotation.set(Math.sin(a) * .5, -a, Math.cos(a) * -.3); } cyl(.05, 1.9, 0x7a5a3a, 0, .5, 0, g); }
  else for (let i = 0; i < 11; i++) { const a = i * 2.4, l = mesh(new THREE.ConeGeometry(.14, 1.2 + (i % 3) * .3, 4), G[i % 3], Math.cos(a) * .3, 1.1, Math.sin(a) * .3, g); l.rotation.set(Math.sin(a) * .5, 0, -Math.cos(a) * .5); }
  solid(x - .42 * s, z - .42 * s, x + .42 * s, z + .42 * s);
}
plant(.65, 14.5, .85, 0xef5b4c, 0); plant(21.1, 13.9, 1.35, 0xfff1d6, 1); plant(9.2, 13.9, 1.1, 0x35607a, 1); plant(21.2, 6.9, .9, 0xe9b44c, 0);
// wall art, clock, shelf
const art = (w, h, fn, tw = 24, th = 20) => [paint(tw, th, fn), w, h];
function frame(spec, x, y, side, c = wood2) { const [t, w, h] = spec, g = group(side ? .05 : x, y, side ? x : .05); if (side) g.rotation.y = Math.PI / 2; box(w + .16, h + .16, .06, c, 0, -h / 2 - .08, 0, g); pic(t, w, h, 0, 0, .04, g); }
frame(art(1.3, 1, r => { r('#ffd98a', 0, 0, 24, 20); r('#ef8a5b', 0, 9, 24, 11); r('#fff6e0', 14, 4, 5, 5); r('#7e2f45', 0, 14, 10, 6); r('#a9434a', 7, 12, 17, 8); }), 11.35, 4, 1);
frame(art(1, 1.3, r => { r('#fff1d6', 0, 0, 20, 26); r('#2f8f8b', 5, 9, 10, 12); r('#2f8f8b', 5, 5, 3, 4); r('#2f8f8b', 12, 5, 3, 4); r('#fff1d6', 7, 11, 2, 2); r('#fff1d6', 11, 11, 2, 2); r('#ef5b4c', 9, 14, 2, 1); }, 20, 26), 6.6, 3.7, 1, 0xe9b44c);
frame(art(1.3, .9, r => { r('#35607a', 0, 0, 24, 18); r('#fff1d6', 4, 4, 4, 4); r('#4f8aa0', 0, 12, 24, 6); r('#fff1d6', 12, 9, 7, 3); r('#ef5b4c', 14, 5, 1, 4); }, 24, 18), 8.4, 4.1, 0, 0xe9b44c);
frame(art(.8, 1, r => { r('#ef5b4c', 0, 0, 16, 20); r('#ffd98a', 3, 4, 10, 10); r('#7e2f45', 5, 7, 6, 4); }, 16, 20), 9.6, 4.05, 1);
bake(S);

// Bedroom window with shutters, and a desk window for the pigeon
const skyMat = new THREE.MeshBasicMaterial({ color: 0xbfeaf0 });
function windowAt(x, z, w, h, y, side) {
  const g = group(side ? 0 : x, y, side ? z : 0); if (side) g.rotation.y = Math.PI / 2;
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), skyMat); p.position.z = .04; g.add(p);
  for (const s of [-1, 1]) { box(.16, h + .3, .14, cream, s * (w / 2 + .05), -h / 2 - .15, .08, g); box(w + .3, .16, .14, cream, 0, s * h / 2 + (s > 0 ? 0 : -.16), .08, g); }
  box(.08, h, .08, cream, 0, -h / 2, .07, g); box(w, .08, .08, cream, 0, -.04, .07, g); box(w + .5, .12, .4, 0xc77f52, 0, -h / 2 - .22, .2, g); bake(g); return g;
}
const winBed = windowAt(0, 3.2, 2.2, 2, 3.1, 1), winDesk = windowAt(11.6, 0, 1.9, 1.5, 3.75, 0);
const shutters = [-1, 1].map(s => {
  const h = group(s * 1.15, 0, .17, winBed); for (let i = 0; i < 7; i++) box(.94, .2, .05, 0xe8795a, -s * .57, -.95 + i * .27, .02, h);
  for (const x of [.06, 1.08]) box(.12, 2, .1, 0xc9543f, -s * x, -1, 0, h); for (const y of [-1, .88]) box(1.1, .12, .1, 0xc9543f, -s * .57, y, 0, h); bake(h); h.userData.s = s; return h;
});
// Sunlight: a warm patch on the desk-side floor, and a beam onto the bed when the shutters blow open
const quad = pts => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...pts[0], ...pts[1], ...pts[2], ...pts[0], ...pts[2], ...pts[3]], 3)); return g; };
const SUN = [8.6, 4.1, 11.6, 6.6];
const sunPatch = group(0, 0, 0), sunBits = [];
for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = 8.6 + i * 1.35 + j * .55, z = 4.1 + j * 1.3; sunBits.push(glow(quad([[x, .05, z], [x + 1.25, .05, z], [x + 1.75, .05, z + 1.2], [x + .5, .05, z + 1.2]]), 0xffcf70, .34, 0, 0, 0, sunPatch)); }
sunBits.push(glow(quad([[10.65, 4.5, .1], [12.55, 4.5, .1], [11.9, .05, 6.6], [9.15, .05, 6.6]]), 0xffd98a, .07, 0, 0, 0, sunPatch));
const bedBeam = [glow(quad([[.1, 4.1, 2.1], [.1, 4.1, 4.3], [5.6, 1.25, 3.6], [5.6, 1.25, 1]]), 0xffe6a0, .16, 0, 0, 0, scene), glow(quad([[.1, 2.1, 2.1], [.1, 2.1, 4.3], [2.4, 1.2, 3.8], [2.4, 1.2, 1.4]]), 0xffe6a0, .14, 0, 0, 0, scene)];
const lampGlow = [[7.15, .06, .9, 2.4], [7.2, .06, 11.5, 3.2]].map(([x, y, z, r]) => { const m = glow(new THREE.CircleGeometry(r, 24), 0xffb45a, .25, x, y, z, scene); m.rotation.x = -Math.PI / 2; return m; });

/* ───────────── The human ───────────── */
const human = group(4, 1.07, 0);
const head = group(0, .5, 1.05, human);
{ const skin = 0xf0b890, hair = 0x5b2f33;
  ball(.52, skin, 0, 0, .1, head, 1, .9, 1.02); ball(.56, hair, 0, -.02, -.14, head, 1.06, .95, .95);
  for (const [x, y, z, r] of [[-.4, .16, -.05, .24], [.4, .16, -.05, .24], [0, .32, -.22, .3], [-.3, .3, -.28, .26], [.32, .28, -.32, .28], [.55, -.08, -.35, .22], [-.55, -.1, -.4, .24]]) ball(r, hair, x, y, z, head);
  ball(.1, 0xe39f7c, 0, .5, .22, head); for (const x of [-.3, .3]) ball(.12, 0xef8f78, x, .36, .33, head, 1, .5, 1); bake(head); }
const lids = [-.2, .2].map(x => { const m = box(.22, .05, .06, 0x4a2430, x, .44, .12, head); m.rotation.x = .1; return m; });
const eyes = [-.2, .2].map(x => { const g = group(x, .45, .12, head); ball(.13, 0xffffff, 0, 0, 0, g, 1, .5, 1); ball(.07, 0x3a2140, 0, .06, .02, g, 1, .5, 1); g.visible = false; return g; });
const mouth = ball(.09, 0x9c3f4a, 0, .32, .48, head, 1, .8, .7);
const torso = group(0, 0, 0, human); { const m = mesh(new THREE.CapsuleGeometry(.5, 1.6, 4, 10), 0x6d8fc4, 0, .22, 2.6, torso); m.rotation.x = Math.PI / 2; m.scale.set(1.15, 1, .75); for (const x of [-.7, .7]) { const a = mesh(new THREE.CapsuleGeometry(.17, .9, 3, 8), 0x7fa0d2, x, .04, 2.25, torso); a.rotation.set(Math.PI / 2, 0, x * .3); } }
const quilt = group(0, 0, 0, human);
{ const cols = ['#ef6a55', '#f6d28a', '#2f8f8b', '#fff1d6', '#e9a23f', '#7fb8a8'];
  const t = paint(72, 72, r => { for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const c = cols[(i * 2 + j * 3 + (i * j) % 3) % 6], x = i * 12, y = j * 12; r(c, x, y, 12, 12); r('rgba(60,30,50,.25)', x, y + 11, 12, 1); r('rgba(60,30,50,.25)', x + 11, y, 1, 12); const k = (i + j) % 3, m = cols[(i * 2 + j * 3 + (i * j) % 3 + 3) % 6]; if (k === 0) r(m, x + 4, y + 4, 4, 4); else if (k === 1) { r(m, x + 2, y + 2, 2, 2); r(m, x + 7, y + 7, 2, 2); r(m, x + 7, y + 2, 2, 2); r(m, x + 2, y + 7, 2, 2); } else { r(m, x + 5, y + 2, 2, 8); r(m, x + 2, y + 5, 8, 2); } } });
  const g = new THREE.PlaneGeometry(4.3, 3.9, 26, 26); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), ax = Math.abs(x); let y = .12 + .55 * Math.exp(-(x * x) / .55) * (z > 1.4 ? 1.1 : .95) + Math.sin(x * 4 + z * 2.6) * .03; if (z > 1.5) y += .12; if (ax > 1.88) y -= (ax - 1.88) * 2.3; if (z > 1.75) y -= (z - 1.75) * 3; p.setX(i, clamp(x, -1.98, 1.98)); p.setY(i, y); }
  g.computeVertexNormals(); const m = new THREE.Mesh(g, texMat(t)); m.material.side = THREE.DoubleSide; m.castShadow = m.receiveShadow = true; m.position.z = 3.45; quilt.add(m);
  const f = box(3.9, .14, .42, 0xfff6e4, 0, .1, 1.72, quilt); f.visible = false; }

/* ───────────── The cat ───────────── */
const cat = group(9.6, 0, 7.6), catIn = group(0, 0, 0, cat);
const GING = 0xef9238, GDARK = 0xcf6a26, CRM = 0xfff0d8;
const body = group(0, .52, 0, catIn);
{ ball(.4, GING, 0, 0, -.08, body, 1, .92, 1.45); ball(.34, CRM, 0, -.06, .34, body, .95, 1, .8); ball(.3, CRM, 0, -.17, -.05, body, .9, .7, 1.5);
  for (const z of [-.42, -.16, .1]) { const s = mesh(new THREE.TorusGeometry(.385 - Math.abs(z + .1) * .16, .05, 4, 12, 2.3), GDARK, 0, .01, z, body); s.rotation.z = .42; }
  for (let i = 0; i < 46; i++) { const a = i * 2.399, k = i / 46, z = -.6 + k * 1.05, r = .36 * Math.sqrt(1 - ((z + .08) / .66) ** 2 * .8), u = Math.cos(a) * r, v = Math.sin(a) * r * .92; const m = mesh(new THREE.ConeGeometry(.1, .24, 4), v < -.12 || z > .33 ? CRM : i % 6 ? GING : GDARK, u, v, z, body); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(u, v - .1, -.28).normalize()); }
  bake(body); }
const chead = group(0, .88, .5, catIn);
{ ball(.37, GING, 0, 0, 0, chead, 1.12, .92, .95); ball(.17, CRM, 0, -.1, .27, chead, 1.35, .8, .8);
  for (const s of [-1, 1]) { const e = mesh(new THREE.ConeGeometry(.17, .32, 4), GING, s * .25, .36, -.02, chead); e.rotation.set(-.08, .78, -s * .22); const f = mesh(new THREE.ConeGeometry(.09, .2, 4), 0xff9c94, s * .245, .345, .06, chead); f.rotation.set(-.08, .78, -s * .22);
    for (let i = 0; i < 4; i++) { const m = mesh(new THREE.ConeGeometry(.09, .26, 4), i > 1 ? CRM : GING, s * .37, -.02 - i * .07, .02 - i * .03, chead); m.rotation.z = -s * (1.75 + i * .2); }
    box(.14, .03, .03, GDARK, s * .12, .27, .2, chead).rotation.x = -.6; }
  box(.05, .16, .04, GDARK, 0, .2, .26, chead).rotation.x = -.6; ball(.055, 0xf0686a, 0, -.05, .41, chead, 1.2, .8, .8); bake(chead); }
const ceyes = [-1, 1].map(s => { const g = group(s * .16, .05, .325, chead); ball(.085, 0x2b1830, 0, 0, 0, g, .9, 1.15, .6); lit(new THREE.SphereGeometry(.032, 5, 4), 0xffffff, .025, .045, .05, g); return g; });
const legs = [[-.19, .3], [.19, .3], [-.19, -.42], [.19, -.42]].map(([x, z]) => { const g = group(x, .4, z, catIn); cyl(.1, .28, GING, 0, -.28, 0, g, .13, 8); ball(.125, CRM, 0, -.31, .04, g, 1, .75, 1.2); return bake(g); });
const tail = []; { let p = group(0, .62, -.6, catIn); for (let i = 0; i < 7; i++) { ball([.14, .17, .2, .22, .22, .19, .13][i], i > 4 ? CRM : i % 2 ? GDARK : GING, 0, 0, -.06, p, 1, 1, 1.05); tail.push(p); p = group(0, 0, -.17, p); } }
box(.5, .07, .1, 0x2f8f8b, 0, .7, .36, catIn).rotation.x = -.5; ball(.07, 0xffd94a, 0, .62, .55, catIn);
cat.scale.setScalar(1.45);
const cst = { x: 9.6, z: 7.6, vx: 0, vz: 0, dir: .8, k: 0, perch: null, perchId: null, run: 0, idle: 0, energy: 1, swipe: 0, purr: false, path: [] };

/* ───────────── Troublemakers (moving props) ───────────── */
const phone = group(6.7, 1.34, .95); box(.34, .07, .6, 0x33283f, 0, 0, 0, phone); const phoneLit = lit(new THREE.BoxGeometry(.28, .02, .5), 0x3f5f68, 0, .075, 0, phone);
const PHONES = [{ p: [6.7, 1.33, 1], s: [7.1, 1.9], c: [6.6, 1.33, .85] }, { p: [3.7, .75, 8.85], s: [4.7, 8.9], c: [3.7, .75, 8.5] }, { p: [19.1, 1.6, 5.7], s: [19.9, 6.9], c: [18.9, 1.6, 5.5] }, { p: [13, 1.38, 10.2], s: [13.4, 11.2], c: [13, 1.38, 9.9] }];
const alarm = group(1.15, 1.33, .75); cyl(.27, .2, 0xef5b4c, 0, .1, 0, alarm).rotation.x = Math.PI / 2; alarm.children[0].position.y = .32; cyl(.21, .02, 0xfff6e0, 0, 0, 0, alarm).rotation.x = Math.PI / 2; alarm.children[1].position.set(0, .32, .11); box(.03, .14, .02, 0x3a2140, 0, .32, .13, alarm); box(.1, .03, .02, 0x3a2140, .04, .31, .13, alarm); for (const s of [-1, 1]) { ball(.12, brass, s * .17, .58, 0, alarm, 1, .7, 1); box(.05, .12, .05, 0x3a2140, s * .14, 0, 0, alarm); }
const micro = group(16.45, 1.74, .75); box(1.15, .72, .9, 0xf3e6cf, 0, 0, 0, micro); box(.7, .5, .04, 0x3a2f3f, -.15, .11, .45, micro); const microLit = lit(new THREE.PlaneGeometry(.58, .38), 0x4a3a48, -.15, .36, .48, micro); box(.2, .5, .04, 0xd9c6a4, .4, .11, .45, micro); const microLed = lit(new THREE.PlaneGeometry(.15, .1), 0x5fd08a, .4, .5, .48, micro);
const kettle = group(18.45, 1.82, 1.1); cyl(.3, .36, 0x2f8f8b, 0, 0, 0, kettle, .2); ball(.06, 0x3a2140, 0, .4, 0, kettle); { const s = cyl(.05, .28, 0x2f8f8b, .32, .12, 0, kettle, .04); s.rotation.z = -.8; const h = mesh(new THREE.TorusGeometry(.2, .035, 5, 10, Math.PI), 0x3a2140, 0, .34, 0, kettle); h.name = 'h'; }
const flame = lit(new THREE.CylinderGeometry(.2, .24, .07, 8), 0x5fc8ff, 18.45, 1.81, 1.1, scene);
const washer = group(21.2, .05, .84); box(1.42, 1.54, 1.55, 0xfff6e6, 0, 0, 0, washer); { const d = cyl(.46, .06, 0x9fb4b8, 0, 0, 0, washer, .46, 16); d.rotation.x = Math.PI / 2; d.position.set(0, .7, .8); const e = cyl(.35, .07, 0x4f8aa0, 0, 0, 0, washer, .35, 16); e.rotation.x = Math.PI / 2; e.position.set(0, .7, .81); box(1.2, .16, .04, 0xd9cbb4, 0, 1.3, .78, washer); }
const sock = box(.2, .2, .05, 0xef5b4c, .1, 0, 0, group(0, .7, .86, washer)); const washLed = lit(new THREE.PlaneGeometry(.1, .1), 0x5fd08a, .5, 1.38, .82, washer);
const drip = lit(new THREE.SphereGeometry(.07, 6, 5), 0xa8ecff, 19.75, 2.1, .66, scene);
const door = group(.02, 0, 12.22); box(.1, DOOR[2] - .05, 1.74, 0x2f7f80, 0, 0, .87, door); for (const [y, h] of [[.3, 1.2], [1.8, 1.5]]) for (const z of [.48, 1.26]) box(.05, h, .55, 0x47a09a, .06, y, z, door); ball(.1, brass, .12, 1.65, 1.58, door); box(.06, .1, .36, brass, .08, 1.52, .87, door);
const courier = group(-1.1, 0, 13.1); box(.8, 1.4, .7, 0xe9a23f, 0, .9, 0, courier); box(.6, .9, .6, 0x35506b, 0, 0, 0, courier); ball(.38, 0xc98a62, 0, 2.6, 0, courier); cyl(.41, .22, 0xb8434a, 0, 2.72, 0, courier, .36); box(.4, .07, .5, 0xb8434a, .4, 2.72, 0, courier); const parcel = box(.8, .65, .8, 0xd8a878, .55, 1.15, 0, courier); box(.82, .66, .16, 0xfff1d6, .55, 1.15, 0, courier); bake(courier); courier.visible = false;
const parcels = group(0, 0, 0);
const tvNoise = [0xef5b4c, 0xffd94a, 0x5fc8ff, 0xffffff, 0x7bd07b];
const vac = group(8.6, 0, 14.4); cyl(.48, .2, 0xf6e6cc, 0, .04, 0, vac, .46, 18); cyl(.3, .04, 0x4f8aa0, 0, .24, 0, vac, .3, 14); const vacLed = lit(new THREE.SphereGeometry(.07, 6, 5), 0x5fd08a, 0, .3, .2, vac); box(.7, .5, .2, 0x33283f, 8.6, 0, 14.88, scene);
const pigeon = group(11.6, 2.98, .42); ball(.24, 0x8c93b8, 0, .24, 0, pigeon, 1.35, 1, .95); const pgHead = group(.24, .48, .05, pigeon); ball(.15, 0x4d9088, 0, 0, 0, pgHead); { const b = mesh(new THREE.ConeGeometry(.05, .16, 4), 0xf2a541, .19, 0, 0, pgHead); b.rotation.z = -1.57; ball(.04, 0xef5b4c, .07, .05, .12, pgHead); } box(.35, .08, .2, 0x5f658c, -.38, .22, 0, pigeon); pigeon.visible = false;
const platter = group(21.2, 1.54, 8.8); cyl(.36, .03, 0x2b2030, 0, 0, 0, platter, .36, 18); cyl(.12, .035, 0xef5b4c, 0, .003, 0, platter); box(.05, .037, .3, 0x5d4a60, .02, 0, .2, platter); const arm = group(21.48, 1.6, 8.45); box(.05, .04, .5, 0xe8dcc0, 0, 0, .22, arm);
const vase = group(16.95, 1.59, 5.3); cyl(.17, .3, 0x6d5b94, 0, 0, 0, vase, .27); cyl(.27, .25, 0x6d5b94, 0, .3, 0, vase, .12); cyl(.14, .1, 0xe9b44c, 0, .53, 0, vase, .18);
const printer = group(11.75, 1.84, .85); box(.9, .42, .75, 0xf3e6cf, 0, 0, 0, printer); box(.8, .06, .4, 0x4f4358, 0, .42, -.05, printer); const paper = box(.55, .02, .6, 0xffffff, 0, .16, .5, printer);
const mouse = group(14, 0, 14); ball(.17, 0x9a8fa6, 0, .15, 0, mouse, .9, .85, 1.35); for (const s of [-1, 1]) ball(.09, 0xf4a7a7, s * .12, .28, .12, mouse, 1, 1, .5); box(.03, .03, .5, 0xf4a7a7, 0, .1, -.42, mouse); mouse.visible = false;
scene.traverse(o => { if (o.isMesh && !o.material.transparent && !o.material.isMeshBasicMaterial && o.parent !== scene) o.castShadow = true; });

/* ───────────── Light and time of day ───────────── */
const hemi = new THREE.HemisphereLight(0xfff3e0, 0xb98a94, 1.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d0, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.target.position.set(RX / 2, 0, RZ / 2); scene.add(sun, sun.target);
const lampLights = [[7.15, 2.4, 1.6], [7, 3, 11.3]].map(([x, y, z]) => { const l = new THREE.PointLight(0xffa050, 0, 11, 1.4); l.position.set(x, y, z); scene.add(l); return l; });
const DAY = [ // nap minutes, sky top, sky bottom, cloud, sun, sun power, ambient, ambient power, lamps
  [0, 0x4fb3cf, 0xbdeadf, 0xffffff, 0xfff0d0, 2.4, 0xfff3e0, 1.9, 0],
  [110, 0x58b0cc, 0xffe6b0, 0xfffaf0, 0xffe2a8, 2.4, 0xfff0d8, 1.8, 0],
  [200, 0xe07f68, 0xffd588, 0xffc0a0, 0xffb066, 2.2, 0xffd9c0, 1.55, .5],
  [290, 0x4a3f86, 0xe8788a, 0xb0628e, 0xd98ab0, 1.2, 0xbfa8e0, 1.4, 1],
  [390, 0x1c2454, 0x4a5596, 0x5a66a8, 0x7f9be8, 1, 0x9aa4e8, 1.15, 1.2]];
const cA = new THREE.Color(), cB = new THREE.Color();
function daylight(t) {
  let i = 0; while (i < DAY.length - 2 && t > DAY[i + 1][0]) i++;
  const a = DAY[i], b = DAY[i + 1], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1), mix = j => cA.set(a[j]).lerp(cB.set(b[j]), k), u = post.uniforms;
  for (const [n, j] of [['top', 1], ['bot', 2], ['cloud', 3]]) { mix(j); u[n].value.copy(cA).convertLinearToSRGB(); }
  skyMat.color.copy(mix(1)).lerp(cB.set(b[2]), .5);
  sun.color.copy(mix(4)); sun.intensity = lerp(a[5], b[5], k); hemi.color.copy(mix(6)); hemi.intensity = lerp(a[7], b[7], k);
  const L = lerp(a[8], b[8], k); lampLights.forEach(l => l.intensity = L * 26); lampGlow.forEach(m => m.material.opacity = L * .16);
  const day = clamp(1.25 - t / 250, 0, 1); sunBits.forEach((m, n) => m.material.opacity = (n < 4 ? .34 : .07) * day); G.sunny = day > .15;
  const an = lerp(-.5, .75, clamp(t / 320, 0, 1)); sun.position.set(RX / 2 + Math.sin(an) * 16, lerp(24, 15, clamp(t / 320, 0, 1)), RZ / 2 + Math.cos(an) * 14);
}

/* ───────────── Sound: everything is synthesised ───────────── */
let AC, master, muted = false, noiseBuf;
function initAudio() {
  if (AC) { AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = muted ? 0 : .5; master.connect(AC.destination);
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch { AC = null; }
}
let loudness = 1;                                        // chores really do get louder as their fuse burns
function env(g, t, d, v, a = .005) { v *= loudness; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0004, t + d); }
function tone(f, d = .12, type = 'square', v = .08, at = 0, f2 = f, a) { if (!AC) return; const t = AC.currentTime + at, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t + d); env(g, t, d, v, a); o.connect(g).connect(master); o.start(t); o.stop(t + d + .05); }
function hiss(d = .1, f = 1200, v = .2, at = 0, q = 1, type = 'bandpass') { if (!AC) return; const t = AC.currentTime + at, s = AC.createBufferSource(), b = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; env(g, t, d, v); s.connect(b).connect(g).connect(master); s.start(t, Math.random() * .5); s.stop(t + d + .05); }
const SFX = {
  ok() { [659, 880, 1175].forEach((f, i) => tone(f, .22, 'triangle', .1, i * .06)); }, paw() { hiss(.05, 900, .25); tone(240, .06, 'sine', .15, 0, 140); }, hop() { tone(300, .1, 'sine', .07, 0, 520); },
  meow() { tone(520, .5, 'sawtooth', .05, 0, 330, .1); tone(1040, .45, 'sine', .06, 0, 640, .1); }, crash() { hiss(.5, 3500, .5, 0, .6); [2100, 2700, 3300, 1800].forEach((f, i) => tone(f, .25, 'triangle', .07, i * .05)); }, wake() { [392, 330, 262, 196].forEach((f, i) => tone(f, .4, 'triangle', .12, i * .16)); }, purr() { hiss(.07, 110, .55, 0, 1.4, 'lowpass'); }, step() { hiss(.03, 300, .1); }
};
// lullaby: slow plucked arpeggio, four chords round
const SONG = [[262, 330, 392, 494], [220, 330, 392, 523], [175, 262, 349, 440], [196, 294, 392, 494]]; let beat = 0, beatT = 0;
function music(dt) { beatT -= dt; if (beatT > 0) return; beatT = .42; const c = SONG[(beat / 8 | 0) % 4], n = beat % 8; if (n === 0) { tone(c[0] / 2, 3, 'sine', .07, 0, c[0] / 2, .3); tone(c[2] / 2, 3, 'sine', .04, 0, c[2] / 2, .4); } if ([0, 2, 3, 5, 6].includes(n)) tone(c[[0, 1, 2, 3, 2, 1, 3, 2][n]] * (n === 5 ? 2 : 1), .9, 'triangle', .035); beat++; }

/* ───────────── Things that go wrong ─────────────
   stand: where the cat must be. perch: where it hops to. n: seconds held, or taps.
   loud: how fast it wakes the human. every: seconds between sounds. */
const later = [];                                       // [seconds, fn] effects
const E = [
  { id: 'phone', say: 'The phone is ringing', act: 'Bat the phone quiet', why: 'The phone rang and rang.', tap: 3, loud: 2.5, from: 0, every: 1.1, snd() { for (let i = 0; i < 6; i++) tone(i % 2 ? 1180 : 940, .06, 'square', .05, i * .065); },
    begin(e) { const s = pick(PHONES); e.stand = s.s; e.perch = s.c; e.at = s.p; phone.position.set(...s.p); }, anim(on, t) { phone.rotation.y = on ? Math.sin(t * 60) * .14 * (t % 1.1 < .5) : .3; phoneLit.material.color.set(on ? (t * 6 | 0) % 2 ? 0xffffff : 0x7be0ff : 0x3f5f68); } },
  { id: 'door', say: 'Someone is at the door', act: 'Paw-sign for the parcel', why: 'The courier kept knocking.', tap: 4, loud: 2.4, from: 10, every: 1.7, stand: [1.7, 13.1], perch: [1, 0, 13.1], at: [.3, 3, 13.1], snd() { for (let i = 0; i < 3; i++) { tone(130, .09, 'sine', .4, i * .17, 80); hiss(.04, 500, .3, i * .17); } },
    anim(on, t, e) { const open = on && e.prog > 0 || e.open > 0; door.rotation.y = lerp(door.rotation.y, open ? 1.35 : 0, .16); if (on && !open) door.rotation.y = (t % 1.7 < .5) ? Math.abs(Math.sin(t * 18)) * .05 : 0; courier.visible = on || door.rotation.y > .1; }, done(e) { e.open = 1; later.push([.9, () => e.open = 0]); addParcel(); } },
  { id: 'shutter', say: 'Wind blew the shutters open', act: 'Pull the shutters closed', why: 'Banging shutters and sun in the face.', hold: 1.3, loud: 2.6, from: 18, every: .9, stand: [1.1, 3.2], perch: [.75, 1.6, 3.2], at: [.3, 3.1, 3.2], snd() { hiss(.7, 500, .12, 0, .5); tone(95, .12, 'triangle', .35, .25, 60); hiss(.05, 1500, .25, .25); },
    anim(on, t, e) { shutters.forEach((h, i) => { const o = on ? (1 - e.prog) * (1.9 + Math.sin(t * 7 + i * 2) * .35) : 0; h.rotation.y = lerp(h.rotation.y, h.userData.s * o, .25); }); const b = Math.abs(shutters[0].rotation.y) / 2; bedBeam.forEach((m, i) => { m.visible = b > .05 && G.sunny; m.material.opacity = b * (.2 - i * .04); }); } },
  { id: 'microwave', say: 'The microwave is done. Loudly.', act: 'Poke the microwave', why: 'That microwave would not stop beeping.', tap: 2, loud: 2.6, from: 26, every: 1.25, stand: [16.45, 2.3], perch: [16.95, 1.74, 1.4], at: [16.45, 2.4, .8], snd() { for (let i = 0; i < 3; i++) tone(1976, .14, 'square', .045, i * .24); }, anim(on, t) { microLit.material.color.set(on ? 0xffd070 : 0x4a3a48); microLed.material.color.set(on && (t * 5 | 0) % 2 ? 0xff5040 : 0x5fd08a); } },
  { id: 'kettle', say: 'The kettle is whistling', act: 'Turn off the stove', why: 'The kettle screamed the place down.', hold: 1, loud: 2.2, ramp: .2, from: 45, every: .5, stand: [18.2, 2.3], perch: [17.75, 1.8, 1.1], at: [18.45, 2.3, 1.1], snd(e) { const f = 1500 + Math.min(700, e.age * 90); tone(f, .55, 'sine', .05, 0, f * 1.04, .05); hiss(.5, 4200, .05); }, anim(on, t) { kettle.rotation.z = on ? Math.sin(t * 45) * .06 : 0; flame.visible = on; if (on && Math.random() < .3) puff(18.8, 2.4, 1.1, '#fff', 1); } },
  { id: 'alarm', say: 'Who set an alarm?', act: 'Smack the alarm clock', why: 'The alarm did what alarms do.', tap: 3, loud: 3.6, from: 60, every: .5, stand: [1.2, 1.8], perch: [1.3, 1.33, 1.05], at: [1.15, 1.9, .75], snd() { for (let i = 0; i < 5; i++) tone(2300, .04, 'square', .04, i * .08); }, anim(on, t) { alarm.rotation.z = on ? Math.sin(t * 50) * .2 : 0; alarm.position.y = 1.33 + (on ? Math.abs(Math.sin(t * 25)) * .08 : 0); } },
  { id: 'tv', say: 'The TV switched itself on', act: 'Switch off the TV', why: 'The TV was playing a monster truck rally.', hold: 1.2, loud: 2.4, from: 75, every: .32, stand: [1.95, 8.4], perch: [1.05, .97, 9.7], alt: { stand: [4.6, 9.4], perch: [3.5, .75, 9.2], act: 'Sit on the remote' }, at: [.8, 2.6, 8.3], snd() { hiss(.22, 400 + Math.random() * 1600, .16, 0, 3); if (Math.random() < .4) tone(200 + Math.random() * 500, .16, 'sawtooth', .04); }, anim(on, t) { tvMat.color.set(on ? tvNoise[(t * 7 | 0) * 3 % 5] : 0x2b2438); } },
  { id: 'pigeon', say: 'A pigeon has opinions', act: 'Hiss at the pigeon', why: 'Out-argued by a pigeon.', tap: 3, loud: 1.7, from: 90, every: 1.5, stand: [11.4, 2.4], perch: [11.1, 1.65, 1.2], at: [11.6, 3.7, .4], snd() { [0, .22, .4].forEach((a, i) => tone(330 + i * 40, .2, 'triangle', .12, a, 290, .04)); }, swipe() { hiss(.25, 3800, .22); }, anim(on, t) { pigeon.visible = on; pgHead.position.x = .24 + Math.sin(t * 9) * .06; pigeon.rotation.y = Math.sin(t * 1.7) > 0 ? .4 : 2.4; }, done() { for (let i = 0; i < 8; i++) puff(11.6, 3.4, .5, i % 2 ? '#8c93b8' : '#fff', 0); } },
  { id: 'faucet', say: 'Drip. Drip. Drip.', act: 'Twist the tap shut', why: 'Drip, drip, awake.', hold: .9, loud: 1, ramp: .16, from: 40, every: .75, stand: [19.75, 2.3], perch: [20.2, 1.74, 1.1], at: [19.75, 2.4, .5], snd() { tone(900, .07, 'sine', .16, 0, 1700); }, anim(on, t) { drip.visible = on; drip.position.y = 2.2 - (t % .75) * .55; } },
  { id: 'vacuum', say: 'The robot vacuum is on patrol', act: 'Sit on the vacuum', why: 'The robot vacuum bumped the bed.', hold: .7, loud: 2.3, from: 110, every: .25, move: true, snd() { tone(118, .3, 'sawtooth', .05, 0, 124, .05); hiss(.3, 700, .06); }, begin(e) { e.path = []; }, anim(on, t, e, dt) { vacLed.material.color.set(on ? 0xff5040 : 0x5fd08a); if (on && !e.working) roam(vac, e, dt, 2.1, () => [2 + Math.random() * 7, 1.6 + Math.random() * 6]); else if (!on) { e.path = e.path || []; const d = Math.hypot(vac.position.x - 8.6, vac.position.z - 14.4); if (d > .3 && G.mode === 'play') roam(vac, e, dt, 1.6, () => [8.6, 14.4]); } e.stand = [vac.position.x, vac.position.z]; e.perch = [vac.position.x, .28, vac.position.z]; e.at = [vac.position.x, .7, vac.position.z]; } },
  { id: 'washer', say: 'The washer hit its spin cycle', act: 'Lean on the washer', why: 'The washing machine tried to leave home.', hold: 1.8, loud: 2.3, from: 125, every: .22, stand: [21.2, 2.3], perch: [21.2, 1.74, .9], at: [21.2, 1.9, .9], snd() { tone(70, .16, 'triangle', .3, 0, 55); hiss(.08, 300, .14); }, anim(on, t, e) { const q = on ? 1 - e.prog * .7 : 0; washer.position.x = 21.2 + Math.sin(t * 55) * .06 * q; washer.rotation.z = Math.sin(t * 43) * .025 * q; if (on) sock.parent.rotation.z = -t * 14; washLed.material.color.set(on ? 0xff5040 : 0x5fd08a); } },
  { id: 'blanket', say: 'The quilt is slipping off', act: 'Tug the quilt back up', why: 'Cold feet.', hold: 1.5, loud: 1.9, from: 140, every: 1.4, stand: [6.6, 4], perch: [5.2, 1.3, 3.6], at: [4.6, 1.8, 3.2], reach: 3.7, snd() { hiss(.3, 2500, .06); tone(210, .18, 'sine', .08, .1, 180); }, anim(on, t, e) { const s = on ? (1 - e.prog) : 0; quilt.position.z = lerp(quilt.position.z, s * 1.15, .1); quilt.position.x = lerp(quilt.position.x, s * .4, .1); torso.position.x = on ? Math.sin(t * 40) * .02 : 0; } },
  { id: 'vase', say: 'The vase is teetering', act: 'Steady the vase', why: 'For once, the vase was not your fault.', hold: 1, loud: .5, from: 100, every: .6, fuse: 9, burst: 26, stand: [16.2, 6.8], perch: [17.2, 1.6, 6.05], at: [16.95, 2.3, 5.3], snd(e) { tone(700 + e.age * 60, .06, 'triangle', .12); tone(620 + e.age * 60, .06, 'triangle', .1, .14); }, anim(on, t, e) { vase.visible = !(e.broke > 0); const a = on ? (.1 + e.age * .035) * (1 - e.prog) : 0; vase.rotation.z = Math.sin(t * (5 + e.age)) * a; vase.position.x = 16.95 - a * .4; }, boom(e) { SFX.crash(); e.broke = 1; e.cool = 40; for (let i = 0; i < 14; i++) puff(16.4, .8, 5.6, i % 3 ? '#8b78b8' : '#e9b44c', 0); later.push([30, () => e.broke = 0]); } },
  { id: 'record', say: 'The record is skipping', act: 'Lift the needle', why: 'The same half-second of jazz, 400 times.', hold: 1, loud: 2, from: 160, every: .5, stand: [19.9, 9.2], perch: [21.1, 1.37, 9.35], at: [21.2, 1.9, 8.8], snd() { tone(523, .1, 'triangle', .1); tone(659, .12, 'triangle', .1, .1); hiss(.04, 3000, .2, .24); }, anim(on, t, e) { if (on) platter.rotation.y = -(t % .5) * 3; arm.rotation.y = lerp(arm.rotation.y, on ? -.75 * (1 - e.prog) : 0, .2); } },
  { id: 'printer', say: 'The printer has started. Nobody asked.', act: 'Fight the printer', why: 'The printer printed one test page. Then forty.', tap: 5, loud: 2.4, from: 180, every: .45, stand: [12.2, 2.4], perch: [11.4, 1.65, 1.35], at: [11.75, 2.6, .9], snd() { tone(160, .2, 'sawtooth', .05, 0, 260); hiss(.12, 1800, .15, .2); }, anim(on, t) { paper.position.z = .3 + (on ? (t * 1.3 % 1) * .5 : 0); printer.position.y = 1.84 + (on ? Math.abs(Math.sin(t * 30)) * .04 : 0); } },
  { id: 'mouse', say: 'A mouse! Squeaking!', act: 'Pounce', why: 'Bested by a mouse. You will never live it down.', tap: 1, loud: 1.7, from: 200, every: .8, move: true, snd() { tone(2600, .06, 'sine', .08, 0, 3300); tone(2900, .06, 'sine', .07, .1, 3500); }, begin(e) { e.path = []; mouse.position.set(20.4, 0, 14); }, anim(on, t, e, dt) { mouse.visible = on; if (on && !e.working) { roam(mouse, e, dt, 4.3, () => { let b = [10, 7], bd = -1; for (let i = 0; i < 6; i++) { const p = [1.5 + Math.random() * 19, 2.5 + Math.random() * 11.5], d = Math.hypot(p[0] - cst.x, p[1] - cst.z); if (d > bd) { bd = d; b = p; } } return b; }); mouse.position.y = Math.abs(Math.sin(t * 22)) * .06; } e.stand = [mouse.position.x, mouse.position.z]; e.perch = [mouse.position.x, 0, mouse.position.z]; e.at = [mouse.position.x, .5, mouse.position.z]; } }
];
const ev = Object.fromEntries(E.map(e => [e.id, e]));
E.forEach(e => Object.assign(e, { on: false, age: 0, prog: 0, cool: 0, total: 0, st: 0, sndT: 0 }));
let nParcels = 0;
function addParcel() { const i = nParcels++ % 7, s = [.8, .6, .7, .55, .75, .6, .5][i]; const pos = [[2.6, 0], [3.5, 0], [4.3, 0], [2.65, .8], [3.5, .6], [5.2, 0], [4.3, .7]][i]; if (nParcels > 7) return; const g = group(pos[0], pos[1], 14.45, parcels); box(s, s * .85, s, [0xd8a878, 0xc9925f, 0xe3b98a][i % 3], 0, 0, 0, g); box(s * 1.02, s * .86, s * .2, i % 2 ? 0xef5b4c : 0xfff1d6, 0, 0, 0, g); g.rotation.y = (i * 1.7 % 1 - .5) * .5; }

/* ───────────── Getting around ───────────── */
const CELL = .5, GW = RX / CELL, GH = RZ / CELL, R = .36;
const hit = (x, z, r = R) => x < r || z < r || x > RX - r || z > RZ - r || solids.some(s => x > s[0] - r && x < s[2] + r && z > s[1] - r && z < s[3] + r);
const grid = new Uint8Array(GW * GH); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) grid[j * GW + i] = hit((i + .5) * CELL, (j + .5) * CELL) ? 1 : 0;
function freeCell(x, z) { let best = 0, bd = 1e9; for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) if (!grid[j * GW + i]) { const d = ((i + .5) * CELL - x) ** 2 + ((j + .5) * CELL - z) ** 2; if (d < bd) { bd = d; best = j * GW + i; } } return best; }
const clear = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / .15); for (let i = 1; i <= n; i++) if (hit(lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n))) return false; return true; };
function route(x, z, tx, tz) { // breadth-first with diagonal steps, then pulled straight
  const s = freeCell(x, z), g = freeCell(tx, tz), from = new Int32Array(GW * GH).fill(-1), cost = new Float32Array(GW * GH).fill(1e9), q = [s]; cost[s] = 0;
  while (q.length) { const c = q.shift(), ci = c % GW, cj = c / GW | 0; for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= GW || j >= GH) continue; const n = j * GW + i; if (grid[n] || (di && dj && (grid[cj * GW + i] || grid[j * GW + ci]))) continue; const k = cost[c] + (di && dj ? 1.414 : 1); if (k < cost[n] - 1e-4) { cost[n] = k; from[n] = c; q.push(n); } } }
  const p = []; for (let c = g; c >= 0; c = from[c]) p.unshift([(c % GW + .5) * CELL, ((c / GW | 0) + .5) * CELL]);
  const out = []; let a = [x, z], i = 0; while (i < p.length) { let j = p.length - 1; while (j > i && !clear(a, p[j])) j--; out.push(a = p[j]); i = j + 1; } return out;
}
function roam(o, e, dt, sp, next) { if (!e.path || !e.path.length) { const n = next(); e.path = route(o.position.x, o.position.z, n[0], n[1]); if (!e.path.length) return; } const [x, z] = e.path[0], dx = x - o.position.x, dz = z - o.position.z, d = Math.hypot(dx, dz), s = sp * dt; if (d <= s) { o.position.x = x; o.position.z = z; e.path.shift(); } else { o.position.x += dx / d * s; o.position.z += dz / d * s; o.rotation.y = Math.atan2(dx, dz); } }

/* ───────────── Balance for the minigame build ─────────────
   Everything here is softer than the original, because each chore now takes a few seconds of attention. */
// Trouble comes in waves of up to three. All of it counts, so a wave is stressful, but clearing it fast wins the sleep back.
// Order matters: every chore has its own fuse (FUSE, in seconds). It starts quiet, swells, and is at full blast when the fuse runs out.
// An alarm can't wait, a dripping tap can. The bar under each bubble shows how long is left.
const FUSE = { alarm: 7, kettle: 8, phone: 8.5, microwave: 12, printer: 12, tv: 13, door: 13, shutter: 13, vacuum: 14, washer: 14, vase: 15, mouse: 19, pigeon: 20, blanket: 22, record: 22, faucet: 26 };
// Seconds to finish each minigame. Run out, or slip up, and the noise gets louder and you go again.
const LIMIT = { phone: 4, door: 7.5, shutter: 6, microwave: 7.5, kettle: 4.5, alarm: 5.5, tv: 6.5, pigeon: 6, faucet: 5.5, vacuum: 4.5, washer: 5.5, blanket: 5.5, vase: 6, record: 4.5, printer: 6, mouse: 6.5 };
const limit = e => LIMIT[e.id] * lerp(1, EASY.tighter, clamp(G.t / EASY.hurryBy, 0, 1));
const tier = e => FUSE[e.id] < 10 ? 0 : FUSE[e.id] < 16 ? 1 : 2;   // can't wait, soon, can wait
const EASY = { start: .2, blast: 4.2, after: .1,         // noise at first, added by full blast, and added for each second past it
  hurry: .82, hurryBy: 420,                               // fuses shorten to this share by this minute
  busy: .2, quiet: 1.6, purr: 9, louder: 1.25,
  wave2: 35, wave3: 100,                                  // nap minutes at which waves grow to two, then three
  stagger: [1.9, .6],                                    // seconds between problems inside a wave, early and late
  lull: [4.5, 1.6], brisk: 300,                           // the pause between waves shrinks until this minute, then holds
  overlap: 170,                                           // from here the next wave starts while the last chore is still going
  others: .8,                                             // the loudest racket counts in full, the rest nearly so
  tighter: .85,                                           // minigame clocks shrink to this share, by the same minute
  louderBy: .6, loudest: 3, jolt: 5, burn: .3, again: .85, // a fumble: louder by this much each time (up to 3), a jolt to the meter, and a bite out of the fuse; then a pause
  boost: 4, quick: 6,                                     // sleep won back per chore, plus up to `quick` more for fuse left over
  calm: 1 };
const fuse = e => FUSE[e.id] * lerp(1, EASY.hurry, clamp(G.t / EASY.hurryBy, 0, 1)), heat = e => e.heat / fuse(e);   // 0 fresh, 1 full blast
let M = null;                                            // the open minigame: { e, phase, t, done }

/* ───────────── Game state ───────────── */
const G = { mode: 'title', t: 0, clock: 0, wake: 0, next: 3, done: 0, sunny: true, target: null, overT: 0, noisy: 0, lastSay: 0, blame: '' };
const keys = {}; let press = false, tapQ = 0, holdT = 0;
let best = 0; try { best = +localStorage.getItem('napping-minigames-best') || 0; } catch { }
const nap = m => `${m / 60 | 0}h ${String(m % 60 | 0).padStart(2, '0')}m`;
let sayT = 0, sayMsg = ''; const say = (m, s = 2.6) => { sayMsg = m; sayT = s; };
function reset() {
  E.forEach(e => { Object.assign(e, { on: false, age: 0, prog: 0, cool: 0, total: 0, open: 0, broke: 0, path: [], working: false }); });
  later.length = 0; M = null; cst.want = null; Object.assign(G, { left: 1, rest: 0, calm: 0, mode: 'play', t: 0, wake: 0, next: 2.2, done: 0, target: null, overT: 0, order: ['phone', 'door', 'shutter', 'microwave'] });
  Object.assign(cst, { x: 7.2, z: 5.8, vx: 0, vz: 0, k: 0, perch: null, perchId: null, energy: 1, path: [], purr: false }); vac.position.set(8.6, 0, 14.4);
  parcels.clear(); nParcels = 0; tapQ = 0; press = false; for (const k in keys) keys[k] = false;
  $('title').hidden = $('over').hidden = $('paused').hidden = true; $('hud').hidden = false; say('Shhh. They just nodded off.', 2.4);
}
function start(e) { Object.assign(e, { on: true, age: 0, heat: 0, slips: 0, prog: 0, sndT: 0, noise: 0, working: false }); e.begin && e.begin(e); say(e.say); }
function finish(e, ok) { e.on = false; e.working = false; e.cool = Math.max(e.cool, 7); if (ok) { const fast = clamp(1.15 - heat(e), 0, 1), won = EASY.boost + EASY.quick * fast; G.wake = Math.max(0, G.wake - won); G.fast = fast; cheer(won, fast); G.calm = EASY.calm; e.prog = 0; G.done++; SFX.ok(); for (let i = 0; i < 7; i++) puff(e.at[0], e.at[1] + .3, e.at[2], i % 2 ? '#ffd94a' : '#fff', 2); e.done && e.done(e); } }
function cheer(won, fast) { // show the sleep they just got back
  const b = $('bar').parentNode, n = document.createElement('em'); n.textContent = '+' + Math.round(won) + '% sleep'; n.className = fast > .55 ? 'quick' : ''; b.querySelector('em')?.remove(); b.append(n); setTimeout(() => n.remove(), 1300);
}
function spawn() {
  const live = E.filter(e => e.on).length, late = clamp(G.t / EASY.brisk, 0, 1);
  if (!G.left) { // between waves: wait for the room to clear, then a short lull
    if (live > (G.t > EASY.overlap ? 1 : 0)) { G.next = .15; G.rest = 0; return; }
    if (!G.rest) { G.rest = 1; G.next = lerp(EASY.lull[0], EASY.lull[1], late) * (.8 + Math.random() * .4); return; }
    G.rest = 0; const big = G.t < EASY.wave2 ? 1 : G.t < EASY.wave3 ? 2 : Math.random() < .75 ? 3 : 2; G.left = Math.max(1, Math.min(big, 3 - live));
  }
  let e; if (G.order.length) e = ev[G.order.shift()]; else { const c = E.filter(e => !e.on && e.cool <= 0 && e.from <= G.t && !(e.broke > 0)); const used = E.filter(q => q.on).map(tier), fresh = c.filter(q => !used.includes(tier(q))); if (c.length) e = pick(fresh.length ? fresh : c); }   // mix urgencies, so every wave is a choice
  if (e) start(e); if (e && live && !G.taught) { G.taught = true; say('Two at once! Shortest bar first.', 4.5); } G.left--; G.next = lerp(EASY.stagger[0], EASY.stagger[1], late) * (.7 + Math.random() * .6);
}
function wakeUp(cause) {
  const w = E.filter(e => e.on).sort((a, b) => b.noise - a.noise)[0];
  G.blame = cause || (w ? w.why : 'It was the sound of your own paws.'); G.mode = 'waking'; M = null; G.overT = 0; G.wake = 100; SFX.wake(); cst.purr = false; press = false;
}
function showOver() {
  G.mode = 'over'; const m = G.t | 0, rec = m > best; if (rec) { best = m; try { localStorage.setItem('napping-minigames-best', m); } catch { } }
  $('blame').textContent = G.blame; $('final').textContent = nap(m);
  $('rank').textContent = m < 60 ? 'Barely shut their eyes' : m < 120 ? 'A respectable power nap' : m < 180 ? 'A proper siesta' : m < 270 ? 'A grand slumber' : m < 420 ? 'A heroic hibernation' : m < 600 ? 'The cat is on its A game' : 'Legendary guardian of naps';
  $('stats').innerHTML = `<span><b>${G.done}</b>things hushed</span><span><b>${nap(best)}</b>${rec ? 'new best nap' : 'best nap'}</span>`;
  $('over').hidden = false; $('hud').hidden = true; $('again').focus();
}

/* ───────────── Update ───────────── */
const near = (x, z, p, r) => Math.hypot(x - p[0], z - p[1]) < r;
const nearBed = () => { const dx = Math.max(2 - cst.x, 0, cst.x - 6), dz = Math.max(0, cst.z - 5.35); return Math.hypot(dx, dz) < 1.35; };
function update(dt) {
  G.clock += dt; const play = G.mode === 'play';
  for (let i = later.length - 1; i >= 0; i--) if ((later[i][0] -= dt) <= 0) later.splice(i, 1)[0][1]();
  if (play) {
    G.t += dt; if ((G.next -= dt) <= 0) spawn();
    // noise
    let sum = 0, top = 0; const g = Math.min(EASY.louder, 1 + G.t / 700), stuck = EASY.busy;
    for (const e of E) {
      e.cool -= dt; if (!e.on) continue; e.age += dt;
      if (!e.working) e.heat += dt; const x = heat(e);
      if (e.age > .8) { const n = (e.loud < 1 ? 1 : .6 + e.loud * .2) * g * (EASY.start + EASY.blast * Math.min(1, x) ** 4 + Math.max(0, e.heat - fuse(e)) * EASY.after) * (1 + e.slips * EASY.louderBy) * (e.working ? stuck * (1 + e.slips * .7) : M ? .75 : 1); sum += n; top = Math.max(top, n); e.noise += n * dt; }
      if ((e.sndT -= dt) <= 0) { e.sndT = e.every; if (!e.working || M) { loudness = (e.working ? .6 : .45 + 1.15 * Math.min(1, x) ** 1.5) * (1 + e.slips * .35); e.snd(e); loudness = 1; } }
      if (e.fuse && x >= 1 && !e.working) { G.wake += e.burst; finish(e, false); e.boom(e); say('Smash. There goes the vase.'); if (G.wake >= 100) return wakeUp('The vase hit the floor. You were nowhere near it. Honest.'); }
    }
    let noise = top + (sum - top) * EASY.others; if (G.calm > 0) { G.calm -= dt; noise *= .5; }
    if (cst.run > 1.2 && !cst.auto && Math.hypot(cst.x - 4, cst.z - 3) < 5.5) { noise += 3; if (G.clock - G.lastSay > 9) { G.lastSay = G.clock; say('Thundering paws near the bed!'); } }
    if (!noise) G.wake -= EASY.quiet * dt; if (cst.purr) G.wake -= EASY.purr * dt;
    G.noisy = noise; G.wake = Math.max(0, G.wake + noise * dt); if (G.wake >= 100) return wakeUp();
    if (M) runMini(dt); else { moveCat(dt); work(dt); } music(dt);
  } else if (G.mode === 'waking') { G.overT += dt; cst.run = 0; cst.k = Math.max(0, cst.k - dt * 5); if (G.overT > 2.1) showOver(); }
}
function moveCat(dt) {
  let sx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), sy = (keys.up ? 1 : 0) - (keys.down ? 1 : 0), wx = 0, wz = 0, mag = 0;
  if (sx || sy) { wx = sx - sy; wz = -sx - sy; const d = Math.hypot(wx, wz); wx /= d; wz /= d; mag = 1; cst.path = []; cst.want = null; }
  else if (cst.path.length) { const p = cst.path[0]; wx = p[0] - cst.x; wz = p[1] - cst.z; const d = Math.hypot(wx, wz); if (d < .16) { cst.path.shift(); } if (d > .01) { wx /= d; wz /= d; mag = 1; } }
  const sunning = G.sunny && cst.x > SUN[0] && cst.x < SUN[2] && cst.z > SUN[1] && cst.z < SUN[3];
  if (sx || sy) cst.auto = false;
  const auto = cst.auto && mag, zoom = auto || (keys.zoom && mag && cst.energy > 0 && !cst.spent), sp = zoom ? 11.5 : 6.8;   // a finger tap always runs, free of charge
  if (auto) cst.energy = Math.min(1, cst.energy + dt * .14); else if (zoom) { cst.energy -= dt * .42; if (cst.energy <= 0) cst.spent = true; } else { cst.energy = Math.min(1, cst.energy + dt * (sunning ? .75 : .14)); if (cst.energy > .25 || !keys.zoom) cst.spent = false; }
  cst.sunning = sunning;
  if (mag && cst.k > 0) { cst.perchId = null; cst.k = Math.max(0, cst.k - dt * 9); }
  const f = cst.k > .35 ? 0 : 1, a = 1 - Math.exp(-dt * 16);
  cst.vx = lerp(cst.vx, wx * sp * f * mag, a); cst.vz = lerp(cst.vz, wz * sp * f * mag, a);
  const nx = cst.x + cst.vx * dt, nz = cst.z + cst.vz * dt; if (!hit(nx, cst.z)) cst.x = nx; else { cst.vx = 0; if (cst.path.length && !mag) cst.path = []; } if (!hit(cst.x, nz)) cst.z = nz; else cst.vz = 0;
  if (hit(cst.x, cst.z)) { const c = freeCell(cst.x, cst.z); cst.x = (c % GW + .5) * CELL; cst.z = ((c / GW | 0) + .5) * CELL; }
  const v = Math.hypot(cst.vx, cst.vz); cst.run = v < .4 ? 0 : zoom ? 1.7 : 1;
  if (v > .4) { const d = Math.atan2(cst.vx, cst.vz); let q = d - cst.dir; q = Math.atan2(Math.sin(q), Math.cos(q)); cst.dir += q * Math.min(1, dt * 14); cst.idle = 0; if (zoom && Math.random() < .5) puff(cst.x, .1, cst.z, '#fff4dd', 1); } else cst.idle += dt;
}
function work(dt) {
  // nearest noisy thing in reach, otherwise the bed
  let t = null, bd = 9; for (const e of E) if (e.on) { // the usual spot, the thing itself from any side, or a second spot such as the TV remote
    const D = p => Math.hypot(cst.x - p[0], cst.z - p[1]), ds = D(e.stand), da = D([e.at[0], e.at[2]]), dr = e.alt ? D(e.alt.stand) : 99;
    const d = Math.min(ds, da, dr); if ((ds < 1.9 || da < (e.reach || 1.9) || dr < 1.75) && d < bd) { bd = d; t = e; e.useAlt = dr < Math.min(ds, da); } }
  if (!t && nearBed()) t = 'bed'; G.target = t; E.forEach(e => e.working = false); cst.purr = false;
  const down = press || keys.act; let taps = tapQ; tapQ = 0; if (down) { holdT += dt; if (holdT > .34) { holdT = .06; taps++; } } else holdT = 0;
  const moving = cst.run > 0 && cst.k < .05 && (keys.up || keys.down || keys.left || keys.right);
  if (t && t !== 'bed' && !moving && (taps || cst.want === t)) return openMini(t);
  if (t && down && !moving) {
    cst.path = []; const id = t === 'bed' ? 'bed' : t.id; if (cst.perchId !== id) { if (cst.k < .1) SFX.hop(); cst.perchId = id; } cst.linger = .55;
    cst.perch = t === 'bed' ? [4.15, 1.75, 3.3] : t.useAlt ? t.alt.perch : t.perch;
  }
  if (cst.linger > 0) cst.linger -= dt; else cst.perchId = null;
  if (cst.perchId) { cst.k = Math.min(1, cst.k + dt * 6); const o = t && t !== 'bed' ? t.at : [4, 1, 1]; if (cst.perchId === 'bed' || !t) cst.dir = lerp(cst.dir, .75, .15); else if (Math.hypot(o[0] - cst.perch[0], o[2] - cst.perch[2]) > .1) { let q = Math.atan2(o[0] - cst.perch[0], o[2] - cst.perch[2]) - cst.dir; q = Math.atan2(Math.sin(q), Math.cos(q)); cst.dir += q * .25; } }
  else cst.k = Math.max(0, cst.k - dt * 6);
  if (!t || cst.perchId === null) return;
  if (t === 'bed') { if (down && cst.k > .7) { cst.purr = true; if ((cst.pT = (cst.pT || 0) - dt) <= 0) { cst.pT = .1; SFX.purr(); if (Math.random() < .3) puff(4.2, 2.6, 3.3, '#ff7b86', 3); } } return; }
}

/* ───────────── Minigames: cut to a close-up, play it, cut back ───────────── */
const c = { x: 0, y: -2.5, dx: 0, dy: 0, down: false, hit: false, up: false, px: 0, py: -2.5, key: 0, sq: 0 };
const mparts = [], CUT = .16;
const mini = makeMinis({ THREE, box, cyl, ball, mesh, lit, group, glow, paint, texMat, bake, clamp, lerp, tone, hiss, SFX, clock: () => G.clock, touch,
  oops() { fumble('Oops!|'); }, spark(x, y, col, kind) { if (mparts.length < 80) mparts.push({ x, y, vx: (Math.random() - .5) * 5, vy: kind === 1 ? 1.6 : 2 + Math.random() * 4, t: 0, c: col, kind }); },
  room: { phone, alarm, kettle, washer, door, courier, winBed, winDesk, human, vac, pigeon, platter, vase, mouse, lampG } });
function openMini(e) {
  M = { e, phase: 'in', t: 0, ready: false }; e.working = true; e.prog = 0; cst.want = null; cst.path = []; cst.vx = cst.vz = cst.run = 0; cst.perchId = e.id; cst.perch = e.useAlt ? e.alt.perch : e.perch; press = false; tapQ = 0;
  for (const k in keys) keys[k] = false; G.target = null; SFX.hop(); hiss(.2, 900, .12); mparts.length = 0;
}
function fumble(why) { // out of time or a wrong move: louder, and try again
  if (!M || M.oops || M.won) return; const e = M.e; e.slips = Math.min(EASY.loudest, e.slips + 1); e.heat += FUSE[e.id] * EASY.burn; G.wake = Math.min(99, G.wake + EASY.jolt); M.oops = EASY.again; M.why = why + (e.slips > 2 ? 'Full volume' : e.slips > 1 ? 'Even louder' : 'It got louder');
  tone(196, .18, 'square', .09, 0, 150); tone(140, .3, 'square', .09, .14, 95); loudness = 1 + e.slips * .35; later.push([.35, () => { if (e.on) { loudness = 1 + e.slips * .35; e.snd(e); loudness = 1; } }]); loudness = 1;
}
function closeMini() { if (!M || M.phase === 'out') return; M.phase = 'out'; M.t = 0; hiss(.2, 700, .12); }
function runMini(dt) {
  const e = M.e; M.t += dt; cst.k = Math.min(1, cst.k + dt * 6); cst.purr = false; E.forEach(o => o.working = o === e);
  if (M.phase === 'in') { if (!M.ready) { M.ready = true; mini.open(e.id); Object.assign(c, { x: 1.5, y: -3.4, down: false, hit: false, up: false }); if (c.key !== 0 || touch) c.key = 1; press = false; } if (M.t > CUT * 2) { M.phase = 'play'; M.t = 0; } if (!M.ready) return; }
  if (M.phase === 'out') { if (M.t > CUT) { e.working = false; M = null; cst.linger = 0; cst.perchId = null; for (const k in keys) if (k === 'act') keys[k] = false; tapQ = 0; return; } }
  // one paw, moved by mouse, finger or keys
  const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), ky = (keys.up ? 1 : 0) - (keys.down ? 1 : 0), W = win.w / mppu / 2 - .3, H = win.h / mppu / 2 - .3, ox = c.x, oy = c.y;
  if (kx || ky) { c.key = 1; const d = Math.hypot(kx, ky); c.x += kx / d * 13 * dt; c.y += ky / d * 13 * dt; } else if (!c.key) { c.x = c.px; c.y = c.py; }
  c.x = clamp(c.x, -W, W); c.y = clamp(c.y, -H, H); c.dx = c.x - ox; c.dy = c.y - oy;
  const down = (press || !!keys.act) || tapQ > 0, was = c.down; tapQ = 0; c.hit = down && !was; c.up = !down && was; c.down = down; c.sq = lerp(c.sq, down ? 1 : 0, .4);
  if (c.hit) SFX.paw(); if (c.hit) c.dx = c.dy = 0;
  if (M.phase !== 'play') return;
  if (!e.on) return closeMini();
  if (M.won) { if ((M.won += dt) > .42) closeMini(); return; }
  if (M.oops) { if ((M.oops -= dt) <= 0) { M.oops = 0; M.clock = limit(e); mini.again(); c.down = true; } return; }   // the press must be let go before it counts again
  M.clock ??= limit(e); if ((M.clock -= dt) <= 0) return fumble('Too slow!|');
  if (M.clock < 2 && (M.clock * 3 | 0) !== ((M.clock + dt) * 3 | 0)) tone(1250, .03, 'square', .035);
  const ok = mini.step(dt, c); if (M.oops) return; e.prog = clamp(mini.S.prog, 0, .99);
  if (ok) { M.won = .001; sayT = 0; finish(e, true); e.working = true; for (let i = 0; i < 12; i++) mparts.push({ x: (Math.random() - .5) * 6, y: -1 + Math.random() * 2, vx: (Math.random() - .5) * 9, vy: 3 + Math.random() * 6, t: 0, c: i % 2 ? '#ffd94a' : '#fff', kind: 2 }); }
}

/* ───────────── Five cats: one model, recoloured ───────────── */
// coat, stripes, white parts, inner ear, nose, eye, sparkle in the eye, collar. patch: calico blobs.
const CATS = [
  { id: 'marmalade', name: 'Marmalade', coat: 0xef9238, dark: 0xcf6a26, pale: 0xfff0d8, ear: 0xff9c94, nose: 0xf0686a, eye: 0x2b1830, glint: 0xffffff, collar: 0x2f8f8b, paw: [0xf6a24c, 0xdf7f33, 0xfff4e2] },
  { id: 'domino', name: 'Domino', coat: 0x504a63, dark: 0x3b3650, pale: 0xfffaf2, ear: 0xc98a9a, nose: 0xf28b9a, eye: 0xf7d453, glint: 0x2b1830, collar: 0xef5b4c, paw: [0x5c5672, 0x453f5a, 0xfffaf2] },
  { id: 'smokey', name: 'Smokey', coat: 0x9ba3b8, dark: 0x6d7691, pale: 0xeef0f5, ear: 0xf0a9ae, nose: 0xe57f88, eye: 0x2b1830, glint: 0xffffff, collar: 0xe9b44c, paw: [0xa8b0c4, 0x7b849e, 0xf3f5f9] },
  { id: 'snowball', name: 'Snowball', coat: 0xfff6ea, dark: 0xe6d3bd, pale: 0xffffff, ear: 0xffaaa2, nose: 0xf4848a, eye: 0x2f6f9c, glint: 0xffffff, collar: 0xd9577a, paw: [0xfff3e4, 0xe9d6c0, 0xffffff] },
  { id: 'patches', name: 'Patches', coat: 0xfff3e0, dark: 0xef9238, pale: 0xfffaf0, ear: 0xff9c94, nose: 0xf0686a, eye: 0x2b1830, glint: 0xffffff, collar: 0x6d5b94, paw: [0xfff1dc, 0xf0a04a, 0xfffaf0], patch: [0xef9238, 0x51485f] }];
const tint = (() => { // remembers each model's first colours, then repaints them by role
  const seen = new Map(), A = new THREE.Color(), B = new THREE.Color();
  return (root, from, to, patch, k) => root.traverse(o => {
    if (!o.isMesh) return; const col = o.geometry.attributes.color;
    if (!col) { if (!seen.has(o)) { const h = o.material.color.getHex(); o.material = o.material.clone(); seen.set(o, h); } const i = from.indexOf(seen.get(o)); if (i >= 0) o.material.color.set(patch && i === 0 && o.userData.patch !== undefined ? patch[o.userData.patch] : to[i]); return; }
    if (!seen.has(o)) seen.set(o, col.array.slice()); const src = seen.get(o), pos = o.geometry.attributes.position, near = (n, h) => { A.set(h); return Math.abs(A.r - src[n]) + Math.abs(A.g - src[n + 1]) + Math.abs(A.b - src[n + 2]) < .02; };
    for (let v = 0; v < col.count; v += 3) { const i = from.findIndex(h => near(v * 3, h)); if (i < 0) continue; let c = to[i];
      if (patch && i < 2) { const x = (pos.getX(v) + pos.getX(v + 1) + pos.getX(v + 2)) / 3 * k, y = (pos.getY(v) + pos.getY(v + 1) + pos.getY(v + 2)) / 3 * k, z = (pos.getZ(v) + pos.getZ(v + 1) + pos.getZ(v + 2)) / 3 * k, n = o.parent === chead ? (x > .06 && y > -.02 ? 1 : x < -.1 && y > .14 ? -1 : 0) : Math.sin(x * 6.5 + z * 3 + .4) + Math.sin(z * 7.5 - x * 2 + 1.2) * 1.1 + Math.sin(y * 6 + 2); c = n > .7 ? patch[0] : n < -.7 ? patch[1] : to[0]; }
      B.set(c); for (let j = 0; j < 3; j++) col.setXYZ(v + j, B.r, B.g, B.b); }
    col.needsUpdate = true; });
})();
let coat = 'marmalade'; try { coat = localStorage.getItem('napping-cat') || coat; } catch { }
tail.forEach((g, i) => { if (i < 5) g.children[0].userData.patch = i % 2; });
function wear(id) {
  const k = CATS.find(q => q.id === id) || CATS[0]; coat = k.id; try { localStorage.setItem('napping-cat', coat); } catch { }
  tint(cat, [GING, GDARK, CRM, 0xff9c94, 0xf0686a, 0x2b1830, 0xffffff, 0x2f8f8b], [k.coat, k.dark, k.pale, k.ear, k.nose, k.eye, k.glint, k.collar], k.patch, 1);
  ceyes.forEach(e => e.children[1].scale.setScalar(k.glint === 0xffffff ? 1 : 1.5));
  tint(mini.pawModel, [0xf6a24c, 0xdf7f33, 0xfff4e2], k.paw, k.patch, .42);
  document.querySelectorAll('.cats button').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === coat)); document.querySelectorAll('.cats span').forEach(n => n.textContent = k.name);
}
const FACE = '...kk.......|..kook......|..koook.....|..kopook....|..koppookkkk|..kopooooodo|..kooooooood|..kooooooood|.koooooooooo|.koooooooooo|.kddoooooooo|.koookookooo|.kddookkoooo|.koooooooooc|.kooppoooccr|.kooppoocccr|..koooooccck|..kooooockcc|...koooooccc|....kkoooooo|......kkkkkk'.split('|');
function catFace(k) {
  const v = document.createElement('canvas'); v.width = 24; v.height = 21; const g = v.getContext('2d'), hex = n => '#' + n.toString(16).padStart(6, '0'), eyes = k.id === 'domino' ? hex(k.eye) : '#4a2c4e';
  FACE.forEach((row, y) => { for (let x = 0; x < 24; x++) { const c = row[x < 12 ? x : 23 - x]; if (c === '.') continue; let f = { k: '#4a2c4e', o: hex(k.paw[0]), d: hex(k.paw[1]), c: hex(k.paw[2]), p: hex(k.ear), r: hex(k.nose) }[c]; if (c === 'k' && (y === 11 || y === 12) && x > 2 && x < 21) f = eyes; if (k.patch && 'od'.includes(c)) f = x > 13 && y < 12 && !(x < 16 && y > 8) ? hex(k.patch[0]) : x < 8 && y < 11 ? hex(k.patch[1]) : hex(k.paw[0]); if (k.id === 'domino' && 'od'.includes(c) && y > 6 && (x === 11 || x === 12)) f = hex(k.pale); g.fillStyle = f; g.fillRect(x, y, 1, 1); } }); return v;
}
document.querySelectorAll('.cats').forEach(box => { CATS.forEach(k => { const b = document.createElement('button'); b.type = 'button'; b.dataset.cat = k.id; b.setAttribute('aria-label', 'Play as ' + k.name); b.append(catFace(k)); b.onclick = () => { wear(k.id); initAudio(); SFX.meow(); }; box.append(b); }); box.append(document.createElement('span')); });
wear(coat);

/* ───────────── Animation (visual only) ───────────── */
function animate(dt) {
  const t = G.clock; for (const e of E) e.anim(e.on, t, e, dt);
  daylight(G.mode === 'title' ? 0 : G.t);
  // human: breathing, stirring, waking
  const up = G.mode === 'waking' || G.mode === 'over', w = G.wake; const br = Math.sin(t * (1.5 + w * .012));
  quilt.scale.y = 1 + br * .05; torso.scale.y = 1 + br * .04; mouth.scale.set(1, .8, .5 + (br + 1) * .25);
  const toss = w > 55 && !up ? Math.sin(t * (w > 80 ? 9 : 4)) * (w - 50) * .0035 : 0; head.rotation.y = lerp(head.rotation.y, up ? 0 : toss, .2);
  head.rotation.x = lerp(head.rotation.x, up ? 1.05 : 0, .12); head.position.y = lerp(head.position.y, up ? 1.35 : .5, .12); head.position.z = lerp(head.position.z, up ? 1.6 : 1.05, .12); torso.rotation.x = lerp(torso.rotation.x, up ? -.12 : 0, .1);
  eyes.forEach((e, i) => { e.visible = up || (w > 82 && i === 0 && t % 1.4 < .7); lids[i].visible = !e.visible; });
  // cat
  const k = cst.k, p = cst.perch || [cst.x, 0, cst.z], s = k * k * (3 - 2 * k);
  cat.position.set(lerp(cst.x, p[0], s), lerp(0, p[1], s) + Math.sin(k * Math.PI) * .7, lerp(cst.z, p[2], s)); cat.rotation.y = cst.dir;
  const run = cst.run, f = t * (run > 1 ? 22 : 15), loaf = cst.purr || (G.mode === 'title') || (cst.idle > 3 && cst.k === 0) ? 1 : 0; cst.loaf = lerp(cst.loaf || 0, loaf, .12); const L = cst.loaf;
  catIn.position.y = Math.abs(Math.sin(f)) * .09 * (run ? 1 : 0) - L * .24 + (cst.purr ? Math.sin(t * 50) * .012 : 0);
  legs.forEach((g, i) => { const ph = run > 1 ? (i < 2 ? 0 : 2.4) : (i === 0 || i === 3 ? 0 : Math.PI); g.rotation.x = run ? Math.sin(f + ph) * .75 : 0; g.scale.y = 1 - L * .55; g.position.y = .4 + L * .04; });
  cst.swipe = Math.max(0, cst.swipe - dt * 5); legs[1].rotation.x -= Math.sin(cst.swipe * Math.PI) * 1.9; legs[1].position.y += Math.sin(cst.swipe * Math.PI) * .18;
  catIn.rotation.x = -Math.sin(cst.swipe * Math.PI) * .22; body.scale.y = 1 + Math.sin(t * 2.4) * .02;
  chead.position.y = .88 - L * .05 + (run ? Math.sin(f * 2) * .02 : Math.sin(t * 2.4) * .015); chead.rotation.y = !run && k < .1 ? Math.sin(t * .9) * .3 * (1 - L) : 0; chead.rotation.x = -.18;
  const blink = cst.purr || (G.mode === 'title') ? .22 : t % 3.7 < .12 ? .12 : 1; ceyes.forEach(e => e.scale.y = blink);
  tail.forEach((g, i) => { g.rotation.x = (i ? .16 : .95) - L * (i ? .16 : .95) - (run > 1 ? (i ? .1 : .6) : 0); g.rotation.y = Math.sin(t * (run ? 7 : 2.2) - i * .55) * (.16 + (i > 3 ? .1 : 0)) + L * .3; });
  bulbs.forEach((b, i) => b.material.color.set((t * 1.2 + i * .37) % 3 < .4 ? 0xfff8d8 : [0xffd070, 0xff9a70, 0x9fe0c8][i % 3]));
}

/* ───────────── Pixel overlay: bubbles, Zs, sparks ───────────── */
const PAL = { k: '#3a2140', w: '#ffffff', r: '#ef5b4c', b: '#3f8fc4', y: '#ffd04a', o: '#ee8f38', g: '#9a8fa6', G: '#dcd2c6', t: '#2f8f8b', n: '#9c5a3c', p: '#ff9c94', v: '#7d69ac' };
const ICON = {
  phone: '...kkkkkk...|...kbbbbk...|...kbwbbk...|...kbbwbk...|r..kbbbbk..r|.r.kbbbbk.r.|...kbbbbk...|.r.kbbbbk.r.|r..kbbbbk..r|...kkkkkk...|...kkwwkk...|...kkkkkk...',
  door: '............|.nnnnnnnnnn.|.nyywwwwyyn.|.nyywwwwyyn.|.nyyyyyyyyn.|.nyykyykyyn.|.nykykkykyn.|.nyykkkkyyn.|.nyykkkkyyn.|.nyyykkyyyn.|.nyyyyyyyyn.|.nnnnnnnnnn.',
  shutter: '............|.....ggg....|........g...|.ggggggg....|............|.gggggggggg.|...........g|..........g.|.ggggggggg..|............|...ggggg....|.......gg...',
  microwave: '............|kkkkkkkkkkkk|kGGGGGGGGGGk|kkkkkkkkkGrk|kyyyyyyykGGk|kyoooooykGkk|kyyyyyyykGGk|kyyyyyyykGkk|kkkkkkkkkGGk|kGGGGGGGGGGk|kkkkkkkkkkkk|.k........k.',
  kettle: '..w..w......|...w..w.....|..w..w......|....kkkk....|...k....k...|..kttttttk..|.ktttttttkkk|kttwttttttkk|kttwtttttk..|ktttttttttk.|.kkkkkkkkk..|..r.o.r.o...',
  alarm: '.yy......yy.|yyy.rrrr.yyy|yy.rwwwwr.yy|..rwwkwwwr..|.rwwwkwwwwr.|.rwwwkwwwwr.|.rwwwkkkwwr.|.rwwwwwwwwr.|..rwwwwwwr..|...rwwwwr...|..kkrrrrkk..|..k......k..',
  tv: '...k....k...|....k..k....|.kkkkkkkkkk.|kkrryyttbbkk|kkrryyttbbkk|kkrryyttbbkk|kkrryyttbbkk|kkwwkkwwkkkk|kkkkwwkkwwkk|.kkkkkkkkkk.|...kk..kk...|............',
  pigeon: '......ggg...|.....gkggg..|....ogtttg..|...oogttt...|.....gvvg...|....gggggg..|...ggGGgggg.|..gggGGGgggg|..ggggGGGgg.|...gggggg...|.....o..o...|....oo.oo...',
  faucet: '...gggg.....|....gg......|.gggggggg...|.gGGGGGGgg..|.ggggggGGgg.|........gGg.|........ggg.|............|.........b..|........bbb.|........bwb.|.........b..',
  vacuum: '............|............|...kkkkkk...|.kkGGGGGGkk.|kGGGGttGGGGk|kGGGttttGGrk|kGGGGttGGGGk|kkkkkkkkkkkk|.kkkkkkkkkk.|..kk....kk..|g..g..g..g..|............',
  washer: '.kkkkkkkkkk.|.kGGGGGGGrk.|.kkkkkkkkkk.|.kwwkkkkwwk.|.kwkbbbbkwk.|.kkbbrwbbkk.|.kkbrrbbbkk.|.kkbbwbbbkk.|.kwkbbbbkwk.|.kwwkkkkwwk.|.kkkkkkkkkk.|..k......k..',
  blanket: 'rrryyyttt...|rwryyytwt...|rrryyytttr..|tttrrryyyr..|twtrrrywyrr.|tttrrryyyrr.|yyytttrrrtt.|ywytwtrrrtt.|yyytttrrrttt|.yyytttrrrtt|...yy.tt.rr.|............',
  vase: '............|....yyyy....|.....vv.....|....vvvv....|...vvvvvv...|..vvwvvvvv..|..vwvvvvvv..|..vvvvvvvv..|...vvvvvv...|....vvvv...r|.....vv...r.|..r.......r.',
  record: '............|...kkkkkk...|..kkkkkkgkk.|.kkkkkkkkgkk|.kkkkrrkkkkk|.kkkrwwrkkkk|.kkkrwwrkkkk|.kkkkrrkkkkk|.kgkkkkkkkkk|..kgkkkkkkk.|...kkkkkk...|............',
  printer: '...wwwwww...|...wkkkkw...|...wwwwww...|.gggggggggg.|gGGGGGGGGrGg|gGGGGGGGGGGg|gkkkkkkkkkkg|.gwwwwwwwwg.|..wkkkwkkw..|..wwwwwwww..|..wkkwkkkw..|..wwwwwwww..',
  mouse: '............|............|.pp.........|.pggg.......|.ggggggg....|.gkgggggg...|pggggggggg..|.gggggggggp.|..g.g..g..p.|..........p.|........pp..|............',
  paw: '............|...rr..rr...|..rrr..rrr..|..rrr..rrr..|rr.r....r.rr|rrr..rr..rrr|rrr.rrrr.rrr|...rrrrrr...|..rrrrrrrr..|..rrrrrrrr..|...rr..rr...|............'
};
const icons = {}; for (const k in ICON) { const c = document.createElement('canvas'); c.width = c.height = 12; const g = c.getContext('2d'); ICON[k].split('|').forEach((r, y) => [...r].forEach((ch, x) => { if (PAL[ch]) { g.fillStyle = PAL[ch]; g.fillRect(x, y, 1, 1); } })); icons[k] = c; }
const bubble = () => Math.max(1, Math.round(ppu / 17), touch ? Math.ceil(34 * (window.devicePixelRatio || 1) / scl / 18) : 1);   // pixel size of the alert bubbles
const pv = new THREE.Vector3();
const scr = (x, y, z) => { pv.set(x, y, z).project(cam); return [Math.round((pv.x + 1) / 2 * iw), Math.round((1 - pv.y) / 2 * ih)]; };
const parts = [];
function puff(x, y, z, c, kind) { if (parts.length < 160) parts.push({ x: x + (Math.random() - .5) * .3, y, z: z + (Math.random() - .5) * .3, vx: (Math.random() - .5) * (kind ? 1.2 : 3.4), vy: kind === 1 ? .8 : kind === 3 ? 1.1 : kind === 4 ? .1 : 1.5 + Math.random() * 2, vz: (Math.random() - .5) * (kind ? 1.2 : 3.4), t: 0, l: kind === 4 ? .9 : .7 + Math.random() * .4, c, kind }); }
const GLY = { heart: ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], star: ['..#..', '..#..', '#####', '.###.', '.#.#.'], paw: ['.#.#.', '#.#.#', '.###.', '.###.'], Z: ['####', '..#.', '.#..', '####'], ZZ: ['######', '....##', '...##.', '..##..', '.##...', '######'], bang: ['##', '##', '##', '##', '..', '##'] };
function glyph(n, x, y, c, s = 1) { fx.fillStyle = c; GLY[n].forEach((r, j) => [...r].forEach((q, i) => { if (q === '#') fx.fillRect(x + i * s, y + j * s, s, s); })); }
const outlined = (n, x, y, c, s = 1) => { for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) glyph(n, x + a * s, y + b * s, '#3a2140', s); glyph(n, x, y, c, s); };
function overlay(dt) {
  fx.clearRect(0, 0, iw, ih); const t = G.clock, u = bubble();
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; if ((p.t += dt) > p.l) { parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.kind === 0 || p.kind === 2) p.vy -= 6 * dt; const [x, y] = scr(p.x, p.y, p.z), k = p.t / p.l;
    if (M && M.ready) continue;
    if (p.kind === 3) outlined('heart', x, y, p.c, u); else if (p.kind === 2) glyph('star', x, y, p.c, u); else if (p.kind === 4) glyph('paw', x, y, p.c, 2 * u); else { fx.fillStyle = p.c; const s = (p.kind === 1 ? 1 + k * 4 : 3 - k * 2) * u | 0; fx.fillRect(x, y, s, s); } }
  if (M && M.ready) { } else if (G.mode === 'waking' || G.mode === 'over') { const [x, y] = scr(4, 3.7, 1.4); outlined('bang', x - 3 * u, y - 14 * u + Math.abs(Math.sin(t * 8)) * -4 | 0, '#ef5b4c', 3 * u); }
  else { const n = G.wake > 75 ? 1 : G.wake > 40 ? 2 : 3; for (let i = 0; i < n; i++) { const k = (t * .38 + i / n) % 1, [x, y] = scr(4.5, 2 + k * 2.6, .9); outlined(k > .4 ? 'ZZ' : 'Z', x + Math.sin(k * 6) * 4 | 0, y, '#ffffff', u); } }
  if (G.mode !== 'play') return;
  const list = E.filter(e => e.on).sort((a, b) => a.at[2] + a.at[0] - b.at[2] - b.at[0]);
  const inMini = M && M.ready; let row = 0;
  if (inMini) miniOverlay(dt, u);
  for (const e of list) {
    if (inMini && e === M.e) continue;
    let [x, y] = scr(...e.at); if (inMini) { const side = win.x > 44 * u; x = side ? win.x - 24 * u : win.x + 16 * u + row * 25 * u; y = side ? Math.max(win.y, (document.body.classList.contains('short') ? 84 : 0) * (window.devicePixelRatio || 1) / scl) + 32 * u + row * 28 * u : win.y + 34 * u; row++; } const hx = heat(e), hot = clamp(hx, 0, 1), jig = e.working ? 0 : Math.round(Math.sin(t * 26) * (hot > .5 ? 1 : 0)), pop = Math.min(1, e.age * 6);
    const w = 18 * u, off = inMini || x < w || x > iw - w || y < w * 1.6 + 6 || y > ih - w; if (!inMini) x = clamp(x, w, iw - w); y = clamp(y - 8 * u, w * 1.6, ih - w * .9); const X = x - w / 2 + jig | 0, Y = y - w - Math.round((1 - pop) * -6) | 0, edge = hot < .5 ? '#3a2140' : hot < .8 ? '#c96a12' : '#c62f34';
    if (!e.working && e.age > .2) { const r = (t * 2 % 1) * 5 | 0; fx.fillStyle = hot > .6 ? '#ef5b4c' : '#fff6e0'; for (const s of [-1, 1]) for (const [a, h] of [[2 + r, 4], [5 + r, 8]]) fx.fillRect(x + s * (w / 2 + a * u) - (s < 0 ? u : 0), Y + w / 2 - h * u / 2, u, h * u); }
    fx.fillStyle = edge; fx.fillRect(X + u, Y - u, w - 2 * u, w + 2 * u); fx.fillRect(X - u, Y + u, w + 2 * u, w - 2 * u); fx.fillRect(X, Y, w, w); if (!off && e.working) { fx.fillRect(x - 3 * u, Y + w + u, 6 * u, u); fx.fillRect(x - 2 * u, Y + w + 2 * u, 4 * u, u); fx.fillRect(x - u, Y + w + 3 * u, 2 * u, u); }
    fx.fillStyle = hot > .7 && (t * 6 | 0) % 2 ? '#ffd0b8' : '#fff6e0'; fx.fillRect(X + u, Y + u, w - 2 * u, w - 2 * u); fx.fillRect(X + 2 * u, Y, w - 4 * u, w); fx.fillRect(X, Y + 2 * u, w, w - 4 * u); fx.imageSmoothingEnabled = false; fx.drawImage(icons[e.id], X + 3 * u, Y + 3 * u, 12 * u, 12 * u);
    if (e.prog > 0) { fx.fillStyle = '#3a2140'; fx.fillRect(X - u, Y - 7 * u, w + 2 * u, 5 * u); fx.fillStyle = '#6fcf7c'; fx.fillRect(X, Y - 6 * u, Math.round(w * clamp(e.prog, 0, 1)), 3 * u); }
    if (!e.working) { const by = Y + w + 2 * u, secs = fuse(e) - e.heat, left = Math.max(u, Math.round(w * Math.min(1, secs / 16))), full = hot >= 1; fx.fillStyle = '#3a2140'; fx.fillRect(X - u, by, w + 2 * u, 5 * u); fx.fillStyle = full ? (t * 7 | 0) % 2 ? '#ff5a4a' : '#ffd04a' : secs > 8 ? '#6fcf7c' : secs > 4 ? '#ffb53e' : '#ff5a4a'; fx.fillRect(X, by + u, full ? w : left, 3 * u); }   // the fuse
    for (let i = 0; i < e.slips; i++) { const px = X + w - 2 * u - i * 5 * u, py = Y - 3 * u; fx.fillStyle = '#3a2140'; fx.fillRect(px - u, py - u, 5 * u, 6 * u); fx.fillStyle = '#ff5a4a'; fx.fillRect(px, py, 3 * u, 4 * u); }   // one red tab for each fumble
    if (G.target === e && !e.prog) { fx.fillStyle = '#ffd04a'; const b = (t * 4 | 0) % 2 * u; for (const [a, c, p, q] of [[-4, -4, 1, 1], [1, -4, -1, 1], [-4, 1, 1, -1], [1, 1, -1, -1]]) { const cx = a < 0 ? X - 3 * u - b : X + w + 2 * u + b, cy = c < 0 ? Y - 3 * u - b : Y + w + 2 * u + b; fx.fillRect(Math.min(cx, cx + p * 4 * u), cy, 5 * u, u); fx.fillRect(cx, Math.min(cy, cy + q * 4 * u), u, 5 * u); } }
  }
  if (!M && cst.path.length) { const p = cst.path[cst.path.length - 1], [x, y] = scr(p[0], .05, p[1]); glyph('paw', x - 5 * u, y - 4 * u, '#fff6e0', 2 * u); }
}

const popK = () => { if (!M) return 0; const k = M.phase === 'in' ? clamp(M.t / (CUT * 2), 0, 1) : M.phase === 'out' ? 1 - clamp(M.t / CUT, 0, 1) : 1; return k >= 1 ? 1 : 1 - (1 - k) ** 3; };
function popRect() { // grows out of the object itself
  const k = popK(), [ox, oy] = scr(...M.e.at), w = Math.max(8, win.w * k), h = Math.max(8, win.h * k); return { x: Math.round(lerp(ox, win.cx, k) - w / 2), y: Math.round(lerp(oy, win.cy, k) - h / 2), w: Math.round(w), h: Math.round(h) };
}
const INK = '#4a2c4e', GOLD = '#ffcf4a', CREAM = '#fffaf0';
function arrow(x, y, a, s, col = CREAM) { // chunky pixel arrowhead; a: 0 right, 1 down, 2 left, 3 up
  for (const [g, cl] of [[1, INK], [0, col]]) { fx.fillStyle = cl; for (let i = 0; i < 4; i++) { const l = (4 - i) * s, d = i * s, w = (l * 2 - s) + g * 2 * s; if (a === 1 || a === 3) fx.fillRect(Math.round(x - w / 2), Math.round(y + (a === 1 ? d : -d) - s / 2 - g * s), w, s + g * 2 * s); else fx.fillRect(Math.round(x + (a ? -d : d) - s / 2 - g * s), Math.round(y - w / 2), s + g * 2 * s, w); } }
}
const dot = (x, y, s, col) => { fx.fillStyle = INK; fx.fillRect(Math.round(x - s / 2) - 1, Math.round(y - s / 2) - 1, s + 2, s + 2); fx.fillStyle = col; fx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s); };
let hintNow = null;
function miniOverlay(dt, u) {
  const X = x => Math.round(win.cx + x * mppu), Y = y => Math.round(win.cy - y * mppu), t = G.clock, q = Math.max(2, Math.round(mppu / 13)), R = popRect(), b = Math.max(2, 2 * u); if (M.oops > .35) { const k = Math.round(Math.sin(M.oops * 70) * 3 * u); R.x += k; }
  fx.save(); fx.beginPath(); fx.rect(R.x, R.y, R.w, R.h); fx.clip();
  fx.fillStyle = '#fff3cf'; for (let i = 0; i < 14; i++) { const a = i * 97.3, x = win.x + ((a * 7 + t * (4 + i % 3 * 2)) % win.w), y = win.y + win.h - ((a * 3 + t * (5 + i % 4)) % win.h); if (Math.sin(t * 1.5 + i) > -.2) fx.fillRect(x | 0, y | 0, i % 4 ? 1 : 2, i % 4 ? 1 : 2); }   // dust in the light
  for (let i = mparts.length - 1; i >= 0; i--) { const p = mparts[i]; if ((p.t += dt) > .8) { mparts.splice(i, 1); continue; } p.x += p.vx * dt * (p.kind === 1 ? .35 : 1); p.y += p.vy * dt; if (p.kind !== 1) p.vy -= 12 * dt; if (p.kind === 2) outlined('star', X(p.x), Y(p.y), p.c, Math.max(1, q - 1)); else { const s = p.kind === 1 ? 3 + p.t * 9 | 0 : 5; fx.globalAlpha = p.kind === 1 ? .8 - p.t * .8 : 1; const x = X(p.x), y = Y(p.y); fx.fillStyle = p.c; fx.fillRect(x + 1, y, s, s + 2); fx.fillRect(x, y + 1, s + 2, s); fx.globalAlpha = 1; } }
  // the hint, drawn where the paw should go
  hintNow = null; const won = M.won, h = won || M.oops ? null : mini.hint(); mini.highlight(h && h.hi);
  if (h && h.g && !h.off && (!c.down || h.always || h.g === 'tap' || h.g === 'match')) {
    const o = h.at || h, x = X(o.x), y = Y(o.y), k = t * 1.25 % 1; hintNow = h;
    if (h.g === 'tap') { const yy = Y(o.y + (h.up || .95)) - 3 * q - Math.abs(Math.sin(t * 7)) * 3 * q; arrow(x, yy, 1, q, GOLD); }
    else if (h.g === 'drag') { const dx = X(h.to.x) - x, dy = Y(h.to.y) - y, L = Math.hypot(dx, dy), n = Math.max(3, L / (q * 5) | 0), a = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 0 : 2 : dy > 0 ? 1 : 3; for (let i = 1; i < n; i++) dot(x + dx * i / n, y + dy * i / n, q, CREAM); arrow(x + dx, y + dy, a, q, GOLD); const e = Math.min(1, k * 1.35), z = e * e * (3 - 2 * e); outlined('paw', x + dx * z - 5 * q / 2 | 0, y + dy * z - 2 * q | 0, GOLD, q); }
    else if (h.g === 'twist') { const r = 1.72 * mppu; for (let i = 0; i < 13; i++) { const a = -t * 2.4 - i * .34; dot(x + Math.cos(a) * r, y - Math.sin(-a) * r, Math.max(2, q - (i / 5 | 0)), i ? CREAM : GOLD); } outlined('paw', x + Math.cos(t * -2.4 + .3) * r - 2.5 * q | 0, y - Math.sin(t * 2.4 - .3) * r - 2 * q | 0, GOLD, q); }
    else if (h.g === 'scrub') { const r = 1.9 * mppu; for (let i = -5; i < 6; i++) dot(x + i * r / 6, y, q, CREAM); arrow(x + r, y, 0, q, GOLD); arrow(x - r, y, 2, q, GOLD); outlined('paw', x + Math.sin(t * 6) * r * .8 - 2.5 * q | 0, y - 2 * q | 0, GOLD, q); }
    else if (h.g === 'push') { for (let i = 0; i < 2; i++) arrow(x + h.dir * ((t * 3 + i * .9) % 1.8) * 4 * q, y, h.dir > 0 ? 0 : 2, q, GOLD); }
    else if (h.g === 'match') { }
  }
  fx.restore();
  const L = limit(M.e), lf = M.phase === 'in' ? 1 : clamp((M.clock ?? L) / L, 0, 1), bad = M.oops ? (M.oops * 12 | 0) % 2 : 0;
  if (M.oops) { fx.fillStyle = 'rgba(214,58,58,.2)'; fx.fillRect(R.x, R.y, R.w, R.h); }
  // a chunky picture frame with stepped corners, and progress along its lower edge
  const ringF = (o, w, col) => { fx.fillStyle = col; const x = R.x - o, y = R.y - o, W = R.w + 2 * o, H = R.h + 2 * o; fx.fillRect(x + w, y, W - 2 * w, w); fx.fillRect(x + w, y + H - w, W - 2 * w, w); fx.fillRect(x, y + w, w, H - 2 * w); fx.fillRect(x + W - w, y + w, w, H - 2 * w); };
  ringF(0, b, INK); fx.fillStyle = INK; for (const x of [R.x + b, R.x + R.w - 2 * b]) for (const y of [R.y + b, R.y + R.h - 2 * b]) fx.fillRect(x, y, b, b);
  ringF(b, b, bad ? '#ff7a66' : '#fff1d6'); ringF(2 * b, b, bad ? '#ff7a66' : '#fff1d6'); ringF(3 * b, b, INK); fx.fillStyle = '#fff1d6'; for (const x of [R.x, R.x + R.w - b]) for (const y of [R.y, R.y + R.h - b]) fx.fillRect(x, y, b, b); fx.fillStyle = INK; for (const x of [R.x - 2 * b, R.x + R.w + b]) for (const y of [R.y - 2 * b, R.y + R.h + b]) fx.fillRect(x, y, b, b);
  if (!won) { const tw = Math.round(R.w * .7), tx = R.x + (R.w - tw) / 2 | 0, ty = R.y - 4 * b, lw = Math.round(tw * lf), low = lf < .35; fx.fillStyle = INK; fx.fillRect(tx - b, ty, tw + 2 * b, 5 * b); fx.fillStyle = '#8f7088'; fx.fillRect(tx, ty + b, tw, 3 * b); fx.fillStyle = lf > .6 ? '#5bbcc4' : !low ? '#ffb53e' : (t * 8 | 0) % 2 ? '#ff5a4a' : '#ffd04a'; fx.fillRect(tx, ty + b, lw, 3 * b); fx.fillStyle = 'rgba(255,255,255,.45)'; fx.fillRect(tx, ty + b, lw, b); }   // time left
  const pw = Math.round(R.w * .5), px = R.x + (R.w - pw) / 2 | 0, py = R.y + R.h - b; fx.fillStyle = INK; fx.fillRect(px - b, py, pw + 2 * b, 5 * b); fx.fillStyle = '#8f7088'; fx.fillRect(px, py + b, pw, 3 * b); fx.fillStyle = '#6fc987'; fx.fillRect(px, py + b, Math.round(pw * (won ? 1 : mini.S.prog)), 3 * b); fx.fillStyle = '#a4e2ae'; fx.fillRect(px, py + b, Math.round(pw * (won ? 1 : mini.S.prog)), b);
}
let hintKey = '';
function placeHint() { // the words, beside the object
  const el = $('hint'), show = M && M.ready && M.phase !== 'out' && popK() > .6; if (!show || !(hintNow && hintNow.say) && !M.won && !M.oops) { el.hidden = true; hintKey = ''; return; }
  const big = M.won || M.oops, say = M.oops ? M.why : M.won ? (G.fast > .55 ? 'Quick paws!|' : 'Hushed!|') : hintNow.say; if (say !== hintKey) { hintKey = say; const [a, d] = say.split('|'); el.textContent = ''; const s = document.createElement('b'); s.textContent = a; el.append(s, d ? ' ' + d : ''); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); el.classList.toggle('won', !!M.won); el.classList.toggle('bad', !!M.oops); }
  el.hidden = false; const k = scl / (window.devicePixelRatio || 1), h = hintNow || {}, o = big ? { x: 0, y: 1 } : h.lab || h.at || h, q = Math.max(2, Math.round(mppu / 13)), W = el.offsetWidth, H = el.offsetHeight;
  let x = win.cx + o.x * mppu, y = win.cy - o.y * mppu; if (!big) y -= h.g === 'tap' ? ((h.up || .95) * mppu + 9 * q) : h.g === 'twist' ? 2 * mppu : h.g === 'match' || h.g === 'push' ? 1.15 * mppu : h.g === 'scrub' ? (h.up || 1.1) * mppu : h.lab ? .75 * mppu : h.g === 'drag' && h.to.y > h.y + 1 ? -1.6 * mppu : (h.up || .95) * mppu;
  if (h.g === 'push' && !big) x += h.side * mppu * .6;
  x = clamp(x * k - W / 2, win.x * k + 14, (win.x + win.w) * k - W - 14); y = clamp(y * k - H, win.y * k + 14, (win.y + win.h) * k - H - 18); el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
}

/* ───────────── HUD ───────────── */
const fc = $('face').getContext('2d'); let faceState = -1;
function drawFace(s) { if (s === faceState) return; faceState = s; const r = (c, x, y, w, h) => { fc.fillStyle = c; fc.fillRect(x, y, w, h); }; r(['#7fc4c0', '#f2c063', '#f2935c', '#ef5b4c'][s], 0, 0, 28, 28); r('#fff6e0', 1, 17, 26, 11); r('#5b2f33', 5, 3, 18, 14); r('#5b2f33', 3, 7, 22, 12); r('#f0b890', 6, 8, 16, 14); r('#f0b890', 8, 22, 12, 2); r('#5b2f33', 6, 8, 5, 3); r('#5b2f33', 14, 8, 8, 2); r('#ef8f78', 7, 17, 3, 2); r('#ef8f78', 18, 17, 3, 2); if (s < 2) { r('#4a2430', 8, 15, 4, 1); r('#4a2430', 16, 15, 4, 1); } else if (s === 2) { r('#4a2430', 8, 14, 4, 2); r('#4a2430', 16, 15, 4, 1); r('#5b2f33', 8, 11, 4, 1); r('#5b2f33', 16, 12, 4, 1); } else { r('#fff', 8, 13, 4, 4); r('#3a2140', 10, 14, 2, 2); r('#4a2430', 16, 15, 4, 1); } r('#9c3f4a', 12, 19, s ? 4 : 3, s === 3 ? 1 : 2); }
const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
if (touch) { document.body.classList.add('touch'); $('paw').hidden = false; $('zoom').hidden = true; document.querySelector('.keys').innerHTML = '<span><b>Tap</b> a noisy bubble to dash over and fix it</span><span><b>Hold Paw</b> by the bed to purr</span>'; }
let lastPrompt = '';
function hud(dt) {
  if (G.mode !== 'play' && G.mode !== 'waking') return; const m = G.t | 0, c = 750 + m, h = (c / 60 | 0) % 24;
  set('nap', nap(m)); set('clock', `${h % 12 || 12}:${String(c % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`);
  const w = clamp(G.wake, 0, 100), s = w < 35 ? 0 : w < 60 ? 1 : w < 82 ? 2 : 3; drawFace(s); set('mood', ['Fast asleep', 'Sleeping lightly', 'Stirring', 'About to wake'][s]);
  const b = $('bar').firstChild; b.style.width = 100 - w + '%'; b.style.background = ['#4fb3a4', '#f2c063', '#f2935c', '#ef5b4c'][s];
  const z = $('zoom').querySelector('i'); z.style.width = cst.energy * 100 + '%'; z.style.background = cst.sunning ? '#ffe27a' : cst.spent ? '#8c7a90' : '#f2a541';
  const mi = !!(M && M.ready); $('back').hidden = !mi; if (!touch) $('zoom').hidden = mi; else $('paw').hidden = mi;
  if (mi) { $('say').hidden = true; lastPrompt = '!'; return; }
  sayT -= dt; const T = G.target, key = touch ? 'Paw' : 'Space'; let p;
  if (G.mode === 'waking') p = '|Oh no.'; else if (T && T !== 'bed') p = `${key}|${T.useAlt ? T.alt.act : T.act}`; else if (T && w > 6 && (sayT <= 0 || cst.purr)) p = `Hold ${key}|Purr them back to sleep`; else if (sayT > 0) p = '|' + sayMsg; else if (cst.sunning && cst.energy < 1) p = '|Mmm, sunbeam. Zoomies recharging.'; else p = '';
  if (p !== lastPrompt) { lastPrompt = p; const e = $('say'); e.hidden = !p; e.textContent = ''; const [k, v] = p.split('|'); if (k) { const q = document.createElement('kbd'); q.textContent = k; e.append(q); } e.append(v || ''); }
}

/* ───────────── Input ───────────── */
const MAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'zoom', ShiftRight: 'zoom', Space: 'act', KeyE: 'act' };
addEventListener('keydown', e => {
  if (M && e.code === 'Escape' && G.mode === 'play') return closeMini();
  if (G.mode === 'play' && MAP[e.code]) { e.preventDefault(); if (MAP[e.code] === 'act' && !e.repeat) tapQ++; keys[MAP[e.code]] = true; return; }
  if (e.repeat) return;
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyM' && G.mode === 'play') { SFX.meow(); G.wake = Math.min(99, G.wake + 8); say('Meow. Why would you do that?'); }
});
addEventListener('keyup', e => { if (MAP[e.code]) keys[MAP[e.code]] = false; });
const halt = () => { for (const k in keys) keys[k] = false; press = false; if (G.mode === 'play') togglePause(); };
addEventListener('blur', halt); document.addEventListener('visibilitychange', () => document.hidden && halt());
const ray = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v2 = new THREE.Vector2(), gp = new THREE.Vector3();
$('stage').addEventListener('pointerdown', e => {
  if (AC && AC.state !== 'running') AC.resume(); if (e.isPrimary === false && M) return;
  if (G.mode !== 'play') return; if (M) { aim(e); press = true; if (M.phase === 'play') tapQ = 1; return; } const dpr = window.devicePixelRatio || 1, px = e.clientX * dpr / scl, py = e.clientY * dpr / scl, u = bubble();
  let hitE = null, bd = 17 * u; for (const q of E) if (q.on) { const [x, y] = scr(...q.at), w = 18 * u, d = Math.hypot(clamp(x, w, iw - w) - px, clamp(y - 8 * u, w * 1.6, ih - w * .9) - w / 2 - py); if (d < bd) { bd = d; hitE = q; } }
  v2.set(px / iw * 2 - 1, 1 - py / ih * 2); ray.setFromCamera(v2, cam); ray.ray.intersectPlane(floor, gp);
  const onBed = gp.x > 1.2 && gp.x < 6 && gp.z > -1 && gp.z < 4.6;
  if (hitE ? G.target === hitE : onBed && G.target === 'bed') { press = true; tapQ++; return; }
  cst.auto = e.pointerType === 'touch'; cst.want = hitE; const [x, z] = hitE ? hitE.stand : onBed ? [6.7, 3.4] : [gp.x, gp.z]; cst.path = route(cst.x, cst.z, clamp(x, .4, RX - .4), clamp(z, .4, RZ - .4)); cst.linger = 0;
});
const aim = e => { if (e.isPrimary === false) return; const dpr = window.devicePixelRatio || 1; c.px = (e.clientX * dpr / scl - win.cx) / mppu; c.py = (win.cy - e.clientY * dpr / scl) / mppu; if (c.key || (M && M.phase === 'play' && e.type === 'pointerdown')) { c.key = 0; if (e.type === 'pointerdown') { c.x = c.px; c.y = c.py; } } };
addEventListener('pointermove', e => { if (M || c.key === 0) aim(e); });
$('back').onclick = e => { e.currentTarget.blur(); closeMini(); };
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => press = false);
$('paw').addEventListener('pointerdown', e => { e.preventDefault(); press = true; tapQ++; });
function togglePause() { if (G.mode === 'play') { G.mode = 'pause'; $('paused').hidden = false; $('resume').focus(); } else if (G.mode === 'pause') { G.mode = 'play'; $('paused').hidden = true; } }
const go = b => { initAudio(); reset(); b.blur(); };
$('start').onclick = e => go(e.currentTarget); $('again').onclick = e => go(e.currentTarget); $('resume').onclick = e => { e.currentTarget.blur(); togglePause(); }; $('pause').onclick = e => { e.currentTarget.blur(); togglePause(); };
$('mute').onclick = e => { muted = !muted; if (master) master.gain.value = muted ? 0 : .5; e.currentTarget.textContent = muted ? 'Sound off' : 'Sound on'; e.currentTarget.blur(); };

/* ───────────── Frame ───────────── */
function draw(dt) {
  look.copy(mid);
  if (follow) { const r = cat.position.dot(camR), u = cat.position.dot(camU) + .5, mr = mid.dot(camR), mu = mid.dot(camU), sr = Math.max(0, 13.6 - iw / ppu / 2), su = Math.max(0, 10.8 - ih / ppu / 2); look.copy(camR).multiplyScalar(clamp(r, mr - sr, mr + sr)).addScaledVector(camU, clamp(u, mu - su, mu + su)); }
  const r = Math.round(look.dot(camR) * ppu) / ppu, u = Math.round(look.dot(camU) * ppu) / ppu;   // snap to whole pixels
  cam.position.copy(camR).multiplyScalar(r).addScaledVector(camU, u).addScaledVector(camDir, 45); cam.updateMatrixWorld();
  const P = post.uniforms, inM = M && M.ready; P.time.value = G.clock; P.near.value = 0; P.dim.value = inM ? .5 * popK() : 0; render(scene, cam, false, inM); overlay(dt);
  if (inM) {
    mini.paw(c, c.sq); mini.light(sun, hemi); const R = popRect(); P.near.value = 1; P.dim.value = 0; P.pulse.value = Math.sin(G.clock * 7) * .5 + .5; P.rect.value.set(R.x, ih - R.y - R.h, R.w, R.h); P.tH.value = rtHi.texture;
    const mc = mini.cam, bg = mini.scene; mc.layers.set(2); bg.overrideMaterial = hiMat; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(rtHi); renderer.setClearColor(0, 1); renderer.clear(); if (mini.hi) renderer.render(bg, mc); bg.overrideMaterial = null;
    renderer.setScissor(R.x, ih - R.y - R.h, R.w, R.h); render(bg, mc, true); renderer.setScissorTest(false);
  }
  placeHint();
}
function render(scene, cam, cut, still) {
  cam.layers.set(0); scene.overrideMaterial = normalMat; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(rtNormal); renderer.render(scene, cam);
  cam.layers.enable(1); scene.overrideMaterial = null; renderer.shadowMap.autoUpdate = !still; renderer.setRenderTarget(rtColor); renderer.render(scene, cam);
  renderer.setRenderTarget(null); if (cut) renderer.setScissorTest(true); renderer.render(postScene, postCam);
}
let last = 0, tA = 0, tN = 0;
function pace(ms) { if (!touch || slow || document.hidden || ms > 250) return; tA += ms; if (++tN === 120) { if (tA / tN > 27) { slow = 1; resize(); } tA = tN = 0; } }
function loop(now) { requestAnimationFrame(loop); pace(now - last); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; if (G.mode === 'pause') return; update(dt); animate(dt); draw(dt); hud(dt); }
resize(); const stageRO = new ResizeObserver(resize); stageRO.observe($('stage')); requestAnimationFrame(loop);
window.nap = { G, E, ev, cst, keys, update, reset, route, start, solids, hit, tap: () => tapQ++, wakeUp, mini, c, openMini, closeMini, get M() { return M; }, setPress(v) { press = v; }, hud, EASY, FUSE, LIMIT, heat, fumble,
  toCss(v) { const k = scl / (window.devicePixelRatio || 1); return [(win.cx + v.x * mppu) * k, (win.cy - v.y * mppu) * k]; },
  bubbleAt(id) { const u = bubble(), k = scl / (window.devicePixelRatio || 1), w = 18 * u, [x, y] = scr(...ev[id].at); return [clamp(x, w, iw - w) * k, (clamp(y - 8 * u, w * 1.6, ih - w * .9) - w / 2) * k]; } };   // handy for tuning from the console
}
