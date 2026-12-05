import * as THREE from "three";
import { mulberry32, smooth, noise1, clamp, lerp } from "./util.js";

export const PAL = {
  skyDeep: 0x0e1626, skyMid: 0x1e2f4a, moonRim: 0x8fa9d6, snow: 0xe8eef5, snowShade: 0x9fb2c8,
  wood: 0x3a2a22, woodMid: 0x6b4a35, stone: 0x4a4e55, copper: 0xb8642e, fire: 0xff8a2a,
  hot: 0xffd27a, scale: 0x7a1f1a, steel: 0xc9d3dc, sunA: 0xf6b26b, sunB: 0xfde7c4,
};

// ---------- terrain height ----------
function n2(x, z) { return noise1(x * 0.9 + noise1(z * 0.7) * 3.1) * 0.5 + noise1(z * 1.1 + 17.3 + noise1(x * 0.5)) * 0.5; }
export function H(x, z) {
  const flat = smooth(6, 15, Math.hypot(x, z - 4));
  const bump = n2(x * 0.08, z * 0.08) * 0.35 * flat;
  const c = smooth(17, 58, z + n2(x * 0.05, 3) * 4);
  const valley = -46 + n2(x * 0.02, z * 0.02) * 4;
  let y = lerp(bump, valley, c);
  // ridges behind village and to the sides
  y += smooth(-22, -130, z) * (70 + n2(x * 0.02, 9) * 25);
  const side = smooth(38, 150, Math.abs(x) + n2(z * 0.03, 4) * 10);
  y += side * (60 + n2(z * 0.015, x > 0 ? 1 : 5) * 30) * (1 - 0.5 * c);
  // far mountains beyond valley
  y += smooth(260, 420, z) * (90 + n2(x * 0.01, 2) * 50);
  return y;
}

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(1280, 720, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(PAL.skyDeep, 0.006);
  const camera = new THREE.PerspectiveCamera(40, 1280 / 720, 0.1, 3000);

  const rng = mulberry32(1337);
  const R = (a, b) => a + (b - a) * rng();

  // ---------- sky ----------
  const skyU = {
    uTop: { value: new THREE.Color(0x060b16) }, uHor: { value: new THREE.Color(0x1e2f4a) },
    uSunDir: { value: new THREE.Vector3(0.15, 0.05, 1).normalize() }, uSunCol: { value: new THREE.Color(0xffb36b) },
    uSun: { value: 0 }, uStars: { value: 1 }, uMoonDir: { value: new THREE.Vector3(-0.4, 0.55, -0.7).normalize() }, uMoon: { value: 1 },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.9999; }`,
    fragmentShader: `uniform vec3 uTop,uHor,uSunDir,uSunCol,uMoonDir; uniform float uSun,uStars,uMoon; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
      void main(){ vec3 d = normalize(vD); float y = clamp(d.y,-0.2,1.);
        vec3 c = mix(uHor, uTop, pow(clamp(y,0.,1.),0.55));
        float sd = max(dot(d,uSunDir),0.);
        c += uSunCol * uSun * (pow(sd,6.)*0.55 + pow(sd,90.)*1.6 + smoothstep(0.9993,0.9996,sd)*6.0);
        c = mix(c, uSunCol*1.1, uSun*0.35*pow(1.-clamp(y,0.,1.),5.));
        vec3 cell = floor(d*260.); float s = h(cell); float st = step(0.9965, s) * uStars * smoothstep(0.02,0.25,y);
        c += vec3(0.85,0.9,1.0) * st * (0.5 + 0.5*h(cell+3.1));
        float md = dot(d,uMoonDir); c += vec3(0.85,0.9,1.0)*uMoon*(smoothstep(0.9992,0.9995,md)*2.2 + pow(max(md,0.),300.)*0.35);
        gl_FragColor = vec4(c,1.); }`,
  }));
  scene.add(sky);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(0x5d7ba3, 0x1a1e28, 0.35);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0x8fa9d6, 0.9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025;
  const sc = key.shadow.camera; sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 160;
  scene.add(key); scene.add(key.target);
  const forgeLight = new THREE.PointLight(0xff8a2a, 30, 22, 1.6);
  forgeLight.position.set(-2.0, 1.4, -0.6);
  scene.add(forgeLight);
  const anvilLight = new THREE.PointLight(0xffb060, 6, 6, 2);
  anvilLight.position.set(0.1, 1.2, 0.3);
  scene.add(anvilLight);
  const fxLight = new THREE.PointLight(0xff9a40, 0, 30, 1.5); // fire breath / sparks
  scene.add(fxLight);
  const torchLight = new THREE.PointLight(0xff8a2a, 0, 40, 1.4);
  scene.add(torchLight);

  // ---------- materials ----------
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9, metalness: 0, ...o });
  const mats = {
    snow: M(0xe8eef5, { roughness: 1 }), wood: M(PAL.wood), woodMid: M(PAL.woodMid), stone: M(PAL.stone, { roughness: 0.95 }),
    stoneLight: M(0x6a6e75), iron: M(0x3d4148, { metalness: 0.8, roughness: 0.4 }), roof: M(0x4a3428),
    window: new THREE.MeshStandardMaterial({ color: 0x331a08, emissive: 0xff9a3a, emissiveIntensity: 1.6 }),
    coals: new THREE.MeshStandardMaterial({ color: 0x401000, emissive: 0xff6a1a, emissiveIntensity: 2.5, flatShading: true }),
    pine: M(0x1f3a32), trunk: M(0x2e211a), rock: M(0x50565f),
    hotBar: new THREE.MeshStandardMaterial({ color: 0x552200, emissive: 0xff7a20, emissiveIntensity: 2.2 }),
  };

  // ---------- terrain ----------
  const tGeo = new THREE.PlaneGeometry(900, 900, 150, 150);
  tGeo.rotateX(-Math.PI / 2);
  tGeo.translate(0, 0, 200);
  const pos = tGeo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const jx = (rng() - 0.5) * 2.2, jz = (rng() - 0.5) * 2.2;
    const nearVillage = Math.hypot(x, z - 2) < 40;
    const xx = nearVillage ? x : x + jx, zz = nearVillage ? z : z + jz;
    pos.setXYZ(i, xx, H(xx, zz), zz);
  }
  tGeo.computeVertexNormals();
  const nrm = tGeo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const ny = nrm.getY(i);
    const rock = smooth(0.82, 0.62, ny);
    const c = new THREE.Color(0xdfe7f0).lerp(new THREE.Color(0x4a505a), rock * 0.85);
    const v = 0.93 + rng() * 0.07;
    col[i * 3] = c.r * v; col[i * 3 + 1] = c.g * v; col[i * 3 + 2] = c.b * v;
  }
  tGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const terrain = new THREE.Mesh(tGeo.toNonIndexed(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
  terrain.geometry.computeVertexNormals();
  terrain.receiveShadow = true;
  scene.add(terrain);

  // ---------- far mountains ----------
  const mGeo = new THREE.ConeGeometry(1, 1, 7, 1);
  const capGeo = new THREE.ConeGeometry(1, 1, 7, 1);
  const mtns = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + R(-0.1, 0.1);
    const r = R(380, 620);
    const x = Math.sin(a) * r, z = 200 + Math.cos(a) * r;
    const h = R(120, 260), w = R(110, 190);
    const m = new THREE.Mesh(mGeo, mats.rock); m.position.set(x, -40 + h / 2, z); m.scale.set(w, h, w); m.rotation.y = R(0, 6);
    const cap = new THREE.Mesh(capGeo, mats.snow); cap.scale.set(w * 0.42, h * 0.42, w * 0.42); cap.position.set(x, -40 + h - h * 0.21 + 0.5, z); cap.rotation.y = m.rotation.y;
    scene.add(m, cap); mtns.push(m);
  }

  // ---------- pines (instanced) ----------
  const pineGeo = new THREE.ConeGeometry(1, 1, 6, 1);
  const NP = 340;
  const pineA = new THREE.InstancedMesh(pineGeo, mats.pine, NP * 2);
  const pineS = new THREE.InstancedMesh(pineGeo, mats.snow, NP);
  const trunkGeo = new THREE.CylinderGeometry(0.15, 0.2, 1, 5);
  const trunks = new THREE.InstancedMesh(trunkGeo, mats.trunk, NP);
  const pines = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3();
  let pi = 0;
  while (pi < NP) {
    const x = R(-150, 150), z = R(-110, 160);
    const dv = Math.hypot(x * 0.9, z - 2);
    if (dv < 24) continue;
    if (Math.abs(x - 22) < 14 && z > 14 && z < 95) continue; // keep knight path clear
    const y = H(x, z);
    if (y < -44.5 && rng() < 0.4) continue;
    const h = R(5, 10) * (dv < 40 ? 0.9 : 1);
    pines.push([x, y, z, h]);
    q.setFromEuler(new THREE.Euler(0, R(0, 6), 0));
    s3.set(h * 0.32, h * 0.65, h * 0.32); p3.set(x, y + h * 0.15 + h * 0.65 / 2, z); m4.compose(p3, q, s3); pineA.setMatrixAt(pi * 2, m4);
    s3.set(h * 0.24, h * 0.5, h * 0.24); p3.set(x, y + h * 0.45 + h * 0.25, z); m4.compose(p3, q, s3); pineA.setMatrixAt(pi * 2 + 1, m4);
    s3.set(h * 0.12, h * 0.22, h * 0.12); p3.set(x, y + h * 0.93, z); m4.compose(p3, q, s3); pineS.setMatrixAt(pi, m4);
    s3.set(1, h * 0.3, 1); p3.set(x, y + h * 0.1, z); m4.compose(p3, q, s3); trunks.setMatrixAt(pi, m4);
    pi++;
  }
  pineA.castShadow = true;
  scene.add(pineA, pineS, trunks);

  // ---------- village houses ----------
  const village = new THREE.Group(); scene.add(village);
  const boxG = new THREE.BoxGeometry(1, 1, 1);
  const prismG = new THREE.CylinderGeometry(1, 1, 1, 3, 1); prismG.rotateZ(Math.PI / 2); prismG.rotateX(Math.PI / 2); // triangle prism along z? fix below
  // custom roof: extruded triangle along z
  const roofShape = new THREE.Shape(); roofShape.moveTo(-0.5, 0); roofShape.lineTo(0.5, 0); roofShape.lineTo(0, 0.55); roofShape.lineTo(-0.5, 0);
  const roofG = new THREE.ExtrudeGeometry(roofShape, { depth: 1, bevelEnabled: false }); roofG.translate(0, 0, -0.5);
  const chimneys = [];
  const houses = [
    [-11, -6, 0.3], [-17, 3, -0.4], [10, -8, 0.2], [16, 1, 0.5], [-8, -16, 0.1], [7, -18, -0.2], [-22, -10, 0.6], [22, -9, -0.5], [-14, 12, 0.9],
  ];
  const windows = [];
  for (const [x, z, ry] of houses) {
    const g = new THREE.Group(); g.position.set(x, H(x, z) - 0.2, z); g.rotation.y = ry;
    const w = R(4, 5.5), d = R(4.5, 6.5), h = R(2.4, 3.2);
    const body = new THREE.Mesh(boxG, rng() < 0.5 ? mats.woodMid : mats.stoneLight); body.scale.set(w, h, d); body.position.y = h / 2; body.castShadow = body.receiveShadow = true;
    const beam = new THREE.Mesh(boxG, mats.wood); beam.scale.set(w + 0.1, 0.25, d + 0.1); beam.position.y = h; 
    const roof = new THREE.Mesh(roofG, mats.roof); roof.scale.set(w + 0.9, h * 1.0, d + 0.8); roof.position.y = h; roof.castShadow = true;
    const snowRoof = new THREE.Mesh(roofG, mats.snow); snowRoof.scale.set(w + 1.0, h * 1.0, d + 0.9); snowRoof.position.y = h + 0.12;
    const ch = new THREE.Mesh(boxG, mats.stone); ch.scale.set(0.7, 2, 0.7); ch.position.set(w * 0.25, h + 1.4, -d * 0.2);
    const win = new THREE.Mesh(boxG, mats.window); win.scale.set(0.7, 0.8, 0.05); win.position.set(-w * 0.2, h * 0.5, d / 2 + 0.02);
    const win2 = new THREE.Mesh(boxG, mats.window); win2.scale.set(0.05, 0.8, 0.7); win2.position.set(w / 2 + 0.02, h * 0.5, d * 0.1);
    g.add(body, beam, roof, snowRoof, ch, win, win2);
    village.add(g);
    g.updateMatrixWorld(true);
    const cp = new THREE.Vector3(w * 0.25, h + 2.5, -d * 0.2).applyMatrix4(g.matrixWorld);
    chimneys.push(cp);
    windows.push(win.getWorldPosition(new THREE.Vector3()), win2.getWorldPosition(new THREE.Vector3()));
  }

  // ---------- forge (open-front smithy) ----------
  const forge = new THREE.Group(); scene.add(forge);
  const addBox = (mat, sx, sy, sz, x, y, z, parent = forge, cast = true) => {
    const m = new THREE.Mesh(boxG, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  };
  addBox(mats.stone, 7.2, 0.2, 5.0, 0, 0.0, -0.9, forge, false); // floor
  addBox(mats.woodMid, 7.0, 3.4, 0.3, 0, 1.7, -3.3); // back wall
  addBox(mats.woodMid, 0.3, 3.4, 4.6, 3.4, 1.7, -1.1); // right wall
  addBox(mats.woodMid, 0.3, 3.4, 2.0, -3.4, 1.7, -2.3); // left wall partial
  for (const [x, z] of [[-3.4, 1.2], [3.4, 1.2]]) addBox(mats.wood, 0.3, 3.6, 0.3, x, 1.8, z);
  addBox(mats.wood, 7.2, 0.3, 0.32, 0, 3.55, 1.2);
  const roofF = addBox(mats.roof, 8.2, 0.25, 6.2, 0, 4.1, -1.0); roofF.rotation.x = 0.22;
  const roofS = addBox(mats.snow, 8.3, 0.25, 6.3, 0, 4.3, -1.0, forge, false); roofS.rotation.x = 0.22;
  // hearth
  addBox(mats.stone, 1.8, 1.0, 1.6, -2.3, 0.5, -1.6);
  const coals = addBox(mats.coals, 1.3, 0.12, 1.1, -2.3, 1.03, -1.6, forge, false);
  addBox(mats.stone, 0.9, 4.5, 0.9, -2.3, 3.2, -2.5); // chimney
  const hood = addBox(mats.stone, 1.9, 0.5, 1.2, -2.3, 2.2, -2.0);
  // anvil
  const anvil = new THREE.Group(); anvil.position.set(0, 0, 0.2); forge.add(anvil);
  addBox(mats.wood, 0.7, 0.55, 0.7, 0, 0.27, 0, anvil);
  addBox(mats.iron, 0.36, 0.25, 0.3, 0, 0.67, 0, anvil);
  addBox(mats.iron, 0.9, 0.18, 0.38, 0, 0.88, 0, anvil);
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.44, 6), mats.iron); horn.rotation.z = -Math.PI / 2; horn.position.set(0.64, 0.88, 0); anvil.add(horn);
  const hotBar = addBox(mats.hotBar, 0.45, 0.05, 0.08, -0.25, 1.0, 0.0, anvil, false);
  // props
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.38, 0.8, 8), mats.woodMid); barrel.position.set(1.6, 0.4, -0.2); barrel.castShadow = true; forge.add(barrel);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 8), M(0x223040, { metalness: 0.6, roughness: 0.15 })); water.position.set(1.6, 0.79, -0.2); forge.add(water);
  addBox(mats.wood, 2.4, 0.1, 0.6, 1.6, 1.8, -3.0); // shelf
  for (let i = 0; i < 5; i++) addBox(mats.iron, 0.06, 0.6, 0.12, 0.8 + i * 0.35, 2.2, -3.05);
  addBox(mats.wood, 1.2, 0.9, 0.7, 2.5, 0.45, -2.4); // workbench
  // swinging sign
  const sign = new THREE.Group(); sign.position.set(3.4, 3.2, 1.6); forge.add(sign);
  addBox(mats.wood, 0.05, 0.05, 0.8, 0, 0, 0.2, sign);
  const signBoard = new THREE.Group(); signBoard.position.set(0, -0.05, 0.45); sign.add(signBoard);
  addBox(mats.woodMid, 0.06, 0.55, 0.7, 0, -0.33, 0, signBoard);
  const signAnvil = addBox(mats.iron, 0.08, 0.15, 0.35, 0, -0.33, 0, signBoard, false);

  // ---------- snow (points, camera-wrapped) ----------
  const SN = 9000;
  const sPos = new Float32Array(SN * 3), sSeed = new Float32Array(SN);
  for (let i = 0; i < SN; i++) { sPos[i * 3] = rng() * 70; sPos[i * 3 + 1] = rng() * 40; sPos[i * 3 + 2] = rng() * 70; sSeed[i] = rng(); }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  snowGeo.setAttribute("seed", new THREE.BufferAttribute(sSeed, 1));
  const snowU = { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3(1.5, 0, 0.6) }, uFall: { value: 1.2 }, uDensity: { value: 0.4 }, uSize: { value: 1 }, uCol: { value: new THREE.Color(0xdde6f2) }, uFogD: { value: 0.006 } };
  const snow = new THREE.Points(snowGeo, new THREE.ShaderMaterial({
    uniforms: snowU, transparent: true, depthWrite: false,
    vertexShader: `attribute float seed; uniform float uT,uFall,uDensity,uSize; uniform vec3 uCam,uWind; varying float vA;
      void main(){ vec3 B = vec3(70.,40.,70.);
        vec3 off = vec3(sin(uT*0.7+seed*40.)*0.6, 0., cos(uT*0.6+seed*30.)*0.6);
        vec3 p = position + off - uWind*uT*(0.6+seed*0.6) + vec3(0., uFall*uT*(0.7+seed*0.6), 0.);
        p.y = -p.y;
        vec3 rel = mod(p - uCam + B*0.5, B) - B*0.5; vec3 wp = uCam + rel;
        vec4 mv = viewMatrix * vec4(wp,1.);
        float vis = step(seed, uDensity);
        gl_PointSize = vis * uSize * (2.0 + seed*2.6) * 260. / max(-mv.z, 0.5);
        gl_PointSize = min(gl_PointSize, 14.);
        vA = vis * smoothstep(34., 12., length(rel)) * smoothstep(0.4,1.5,-mv.z);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c); if(d>0.5) discard; gl_FragColor = vec4(uCol, vA*smoothstep(0.5,0.15,d)*0.9); }`,
  }));
  snow.frustumCulled = false;
  scene.add(snow);

  // ---------- chimney smoke ----------
  const smokeSrc = [new THREE.Vector3(-2.3, 5.5, -2.5), ...chimneys];
  const SPS = 60;
  const smN = smokeSrc.length * SPS;
  const smP = new Float32Array(smN * 3), smS = new Float32Array(smN);
  for (let i = 0; i < smN; i++) { const s = smokeSrc[Math.floor(i / SPS)]; smP[i * 3] = s.x; smP[i * 3 + 1] = s.y; smP[i * 3 + 2] = s.z; smS[i] = rng(); }
  const smGeo = new THREE.BufferGeometry();
  smGeo.setAttribute("position", new THREE.BufferAttribute(smP, 3));
  smGeo.setAttribute("seed", new THREE.BufferAttribute(smS, 1));
  const smokeU = { uT: { value: 0 }, uWind: { value: new THREE.Vector3(1.2, 0, 0.4) }, uCol: { value: new THREE.Color(0x6a7486) }, uRate: { value: 0.12 } };
  const smoke = new THREE.Points(smGeo, new THREE.ShaderMaterial({
    uniforms: smokeU, transparent: true, depthWrite: false,
    vertexShader: `attribute float seed; uniform float uT,uRate; uniform vec3 uWind; varying float vA;
      void main(){ float age = fract(uT*uRate + seed); vec3 p = position + vec3(0., age*9., 0.) + uWind*age*age*7. + vec3(sin(seed*50.+uT)*0.4*age, 0., cos(seed*70.+uT*0.8)*0.4*age);
        vec4 mv = modelViewMatrix*vec4(p,1.); gl_PointSize = (1.2 + age*7.)*300./max(-mv.z,0.5); gl_PointSize=min(gl_PointSize,180.);
        vA = smoothstep(0.,0.1,age)*(1.-age)*0.32; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(uCol, vA*smoothstep(0.5,0.0,d)); }`,
  }));
  smoke.frustumCulled = false;
  scene.add(smoke);

  // ---------- clouds (instanced puffs) ----------
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
  const NC = 260;
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xc9d2e0, flatShading: true, roughness: 1, emissive: 0x1a2030, transparent: true, opacity: 1 });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, NC);
  for (let i = 0; i < NC; i++) {
    const x = R(-160, 220), z = R(40, 420), y = R(46, 54);
    const s = R(8, 22);
    q.setFromEuler(new THREE.Euler(R(0, 3), R(0, 3), 0)); s3.set(s * 1.6, s * 0.55, s * 1.2); p3.set(x, y, z);
    m4.compose(p3, q, s3); clouds.setMatrixAt(i, m4);
  }
  scene.add(clouds);

  return {
    renderer, scene, camera, mats, skyU, snowU, smokeU, hemi, key, forgeLight, anvilLight, fxLight, torchLight,
    forge, anvil, hotBar, coals, sign, signBoard, clouds, cloudMat, windows, chimneys, village, terrain,
  };
}
