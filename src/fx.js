import * as THREE from "three";
import { mulberry32, clamp } from "./util.js";

// Particle pool rendered as Points; filled per frame from pure functions of t.
function makePool(scene, N, additive) {
  const geo = new THREE.BufferGeometry();
  const P = new Float32Array(N * 3), C = new Float32Array(N * 3), S = new Float32Array(N), A = new Float32Array(N);
  geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
  geo.setAttribute("size", new THREE.BufferAttribute(S, 1));
  geo.setAttribute("alpha", new THREE.BufferAttribute(A, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute vec3 color; attribute float size; attribute float alpha; varying vec3 vC; varying float vA;
      void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = min(size*300./max(-mv.z,0.3), 220.); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(vC, vA*smoothstep(0.5,0.0,d)); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let n = 0;
  return {
    reset() { n = 0; },
    push(x, y, z, r, g, b, size, alpha) { if (n >= N) return; P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z; C[n * 3] = r; C[n * 3 + 1] = g; C[n * 3 + 2] = b; S[n] = size; A[n] = alpha; n++; },
    commit() { for (let i = n; i < N; i++) A[i] = 0; geo.setDrawRange(0, N); for (const k of ["position", "color", "size", "alpha"]) geo.attributes[k].needsUpdate = true; },
  };
}

export function createFX(scene) {
  const add = makePool(scene, 3500, true);
  const nrm = makePool(scene, 3000, false);
  // flight arrows
  const NA = 18;
  const arrowMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 0.04, 1.0), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, flatShading: true }), NA);
  arrowMesh.frustumCulled = false; scene.add(arrowMesh);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), d = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);

  return {
    arrowMesh, NA,
    begin() { add.reset(); nrm.reset(); },
    end() { add.commit(); nrm.commit(); },
    // sparks burst at contact time te from point o
    sparks(t, te, o, n = 40, power = 1, seed = 1, life = 0.9) {
      const dt = t - te; if (dt < 0 || dt > life) return;
      const r = mulberry32(seed * 7919 + 13);
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, el = 0.2 + r() * 1.1, sp = (2 + r() * 4.5) * power;
        const vx = Math.cos(a) * Math.cos(el) * sp, vy = Math.sin(el) * sp, vz = Math.sin(a) * Math.cos(el) * sp;
        const li = life * (0.4 + r() * 0.6); if (dt > li) continue;
        const k = dt / li;
        const x = o.x + vx * dt, y = o.y + vy * dt - 4.9 * dt * dt, z = o.z + vz * dt;
        if (y < 0.02 && o.y > 0.5) continue;
        add.push(x, y, z, 1.0, 0.75 - k * 0.4, 0.3 - k * 0.25, 0.035 * (1 - k * 0.5), 1 - k);
        // short streak tail
        add.push(x - vx * 0.012, y - vy * 0.012, z - vz * 0.012, 1.0, 0.55, 0.15, 0.025, (1 - k) * 0.6);
      }
    },
    // fire breath cone between ts..te
    fire(t, ts, te, mouth, dir, seed = 3, power = 1) {
      if (t < ts || t > te + 1.0) return 0;
      const r = mulberry32(seed);
      const rate = 260, life = 0.9; let lit = 0;
      const t0 = Math.max(ts, t - life);
      const first = Math.ceil(t0 * rate), last = Math.floor(Math.min(t, te) * rate);
      for (let k = first; k <= last; k++) {
        const born = k / rate, age = t - born, u = age / life;
        const h1 = Math.sin(k * 12.9898) * 43758.5453, rr = h1 - Math.floor(h1);
        const h2 = Math.sin(k * 78.233) * 43758.5453, r2 = h2 - Math.floor(h2);
        const h3 = Math.sin(k * 39.425) * 43758.5453, r3 = h3 - Math.floor(h3);
        const sp = 7 * power * (0.8 + rr * 0.4);
        const spread = 0.5 * u;
        const x = mouth.x + dir.x * sp * age + (r2 - 0.5) * spread * 2;
        const y = mouth.y + dir.y * sp * age + (r3 - 0.5) * spread * 2 + age * age * 1.5;
        const z = mouth.z + dir.z * sp * age + (rr - 0.5) * spread * 2;
        const c = u < 0.25 ? [1, 0.95, 0.7] : u < 0.6 ? [1, 0.55, 0.15] : [0.7, 0.2, 0.05];
        add.push(x, y, z, c[0], c[1], c[2], (0.15 + u * 0.9) * power, (1 - u) * 0.75);
        lit++;
      }
      return lit;
    },
    // breath steam puff from nostril
    steam(t, te, o, dir, seed = 5, n = 26) {
      const dt = t - te; if (dt < 0 || dt > 2.2) return;
      const r = mulberry32(seed * 31 + 7);
      for (let i = 0; i < n; i++) {
        const a = r() * 6.28, sp = 0.6 + r() * 1.2, k = dt / 2.2;
        const x = o.x + (dir.x * sp + Math.cos(a) * 0.25) * dt, y = o.y + (dir.y * sp + 0.25) * dt, z = o.z + (dir.z * sp + Math.sin(a) * 0.25) * dt;
        nrm.push(x, y, z, 0.85, 0.88, 0.95, 0.05 + dt * 0.18, (1 - k) * 0.35);
      }
    },
    // radial snow blast (impact / flap)
    snowBlast(t, te, o, radius = 10, n = 400, seed = 9, height = 2.5, dur = 2.6) {
      const dt = t - te; if (dt < 0 || dt > dur) return;
      const r = mulberry32(seed * 131 + 1);
      const k = dt / dur;
      for (let i = 0; i < n; i++) {
        const a = r() * 6.28, sp = (0.3 + r() * 0.7) * radius, h = r() * height;
        const e = 1 - Math.pow(1 - Math.min(1, dt / (dur * 0.6)), 3);
        const x = o.x + Math.cos(a) * sp * e, z = o.z + Math.sin(a) * sp * e;
        const y = o.y + 0.2 + h * Math.sin(Math.min(1, dt / dur * 1.2) * Math.PI) + r() * 0.5 * e;
        nrm.push(x, y, z, 0.9, 0.93, 0.98, 0.2 + r() * 0.5 + e * 0.4, (1 - k) * 0.55);
      }
    },
    embers(t, o, n, spread, seed, col = [1, 0.6, 0.2]) { // ambient rising embers loop
      const r = mulberry32(seed);
      for (let i = 0; i < n; i++) {
        const ph = r(), sp = 0.5 + r() * 0.8, life = 2.5 + r() * 2;
        const age = ((t / life + ph) % 1) * life;
        const x = o.x + (r() - 0.5) * spread + Math.sin(t * 1.3 + i) * 0.2 * age;
        const y = o.y + age * sp, z = o.z + (r() - 0.5) * spread + Math.cos(t * 1.1 + i) * 0.2 * age;
        add.push(x, y, z, col[0], col[1], col[2], 0.03, Math.sin((age / life) * Math.PI) * 0.9);
      }
    },
    glowPoint(o, col, size, alpha) { add.push(o.x, o.y, o.z, col[0], col[1], col[2], size, alpha); },
    setArrow(i, from, to, k, visible) {
      if (!visible) { m4.makeScale(0.0001, 0.0001, 0.0001); arrowMesh.setMatrixAt(i, m4); return; }
      p.copy(from).lerp(to, k); p.y += Math.sin(k * Math.PI) * 2.0;
      d.copy(to).sub(from).normalize(); q.setFromUnitVectors(up, d);
      m4.compose(p, q, s); arrowMesh.setMatrixAt(i, m4);
    },
    setArrowRaw(i, pos, dir) { q.setFromUnitVectors(up, d.copy(dir).normalize()); m4.compose(pos, q, s); arrowMesh.setMatrixAt(i, m4); },
    commitArrows() { arrowMesh.instanceMatrix.needsUpdate = true; },
  };
}
