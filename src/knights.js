import * as THREE from "three";
import { H } from "./world.js";
import { clamp, lerp, mulberry32, smooth } from "./util.js";

// zig-zag path from valley floor up to village edge
const PTS = [[48, 150], [30, 118], [44, 92], [22, 72], [38, 54], [18, 40], [30, 28], [12, 21]];
export const pathCurve = new THREE.CatmullRomCurve3(PTS.map(([x, z]) => new THREE.Vector3(x, H(x, z), z)), false, "catmullrom", 0.3);
const LEN = pathCurve.getLength();
export const NK = 12;
const GAP = 4.2; // meters between riders

export function knightState(t, i, out) {
  // returns {pos, yaw, moving, u}
  const T0 = 89.5, SPEED = 3.2, T_FORM = 133.5;
  const dist = (t - T0) * SPEED - i * GAP + 42;
  const u = clamp(dist / LEN, 0, 1);
  const p = pathCurve.getPointAt(u);
  const tan = pathCurve.getTangentAt(Math.min(u, 0.999));
  const formX = -5 + i * 1.9, formZ = 18.5 + (i % 2) * 1.5;
  const k = smooth(T_FORM + i * 0.12, T_FORM + 2.4 + i * 0.12, t) * smooth(0.75, 0.98, u);
  out.pos.set(lerp(p.x, formX, k), 0, lerp(p.z, formZ, k));
  out.pos.y = H(out.pos.x, out.pos.z);
  out.yaw = lerp(Math.atan2(tan.x, tan.z), Math.PI * 0.02 + (i - 5.5) * 0.04, k);
  out.moving = u < 1 && u > 0 ? 1 - k : 0;
  out.u = u;
  return out;
}

export function createKnights(scene) {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.8, ...o });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.45, 0.55, 1, 7);
  const cone = new THREE.ConeGeometry(0.55, 1, 6);
  const parts = {
    body: new THREE.InstancedMesh(cyl, M(0x3a2e26, { roughness: 0.85 }), NK),
    neck: new THREE.InstancedMesh(cyl, M(0x3a2e26, { roughness: 0.85 }), NK),
    head: new THREE.InstancedMesh(cone, M(0x2e241d, { roughness: 0.85 }), NK),
    legs: new THREE.InstancedMesh(box, M(0x241d18), NK * 4),
    rider: new THREE.InstancedMesh(cyl, M(0x8c231c, { roughness: 0.65 }), NK),
    shield: new THREE.InstancedMesh(cone, M(0x9ca6b2, { metalness: 0.78, roughness: 0.3, emissive: 0x10141a }), NK),
    helm: new THREE.InstancedMesh(cone, M(0xaab4c0, { metalness: 0.82, roughness: 0.28, emissive: 0x141a22 }), NK),
    stick: new THREE.InstancedMesh(box, M(0x3a2a22), NK),
    flame: new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffc055 }), NK),
    lance: new THREE.InstancedMesh(box, M(0x6b4a35), NK),
    banner: new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xb0281c, side: THREE.DoubleSide, flatShading: true }), NK),
  };
  const grp = new THREE.Group(); scene.add(grp);
  for (const k in parts) { parts[k].castShadow = k !== "flame"; parts[k].frustumCulled = false; grp.add(parts[k]); }
  const root = new THREE.Object3D(), child = new THREE.Object3D();
  const st = { pos: new THREE.Vector3(), yaw: 0 };
  const torches = Array.from({ length: NK }, () => new THREE.Vector3());
  const heads = Array.from({ length: NK }, () => new THREE.Vector3());
  function put(mesh, idx, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    child.position.set(x, y, z); child.rotation.set(rx, ry, rz); child.scale.set(sx, sy, sz);
    child.updateMatrix(); const m = new THREE.Matrix4().multiplyMatrices(root.matrix, child.matrix);
    mesh.setMatrixAt(idx, m); return m;
  }
  const tv = new THREE.Vector3();
  return {
    group: grp, torches, heads,
    update(t, lookUp = 0, torchOn = 1) {
      for (let i = 0; i < NK; i++) {
        knightState(t, i, st);
        const ph = t * 7.5 + i * 1.3;
        const bob = Math.abs(Math.sin(ph)) * 0.12 * st.moving;
        root.position.copy(st.pos); root.rotation.set(0, st.yaw, 0); root.updateMatrix();
        put(parts.body, i, 0, 1.38 + bob, 0, 0.72, 1.75, 0.75, Math.PI / 2);
        put(parts.neck, i, 0, 1.9 + bob, 0.82, 0.38, 0.85, 0.44, 0.55);
        put(parts.head, i, 0, 2.15 + bob, 1.2, 0.36, 0.72, 0.36, Math.PI * 0.62);
        for (let l = 0; l < 4; l++) {
          const lz = l < 2 ? 0.6 : -0.6, lx = l % 2 ? 0.22 : -0.22;
          const sw = Math.sin(ph + (l === 0 || l === 3 ? 0 : Math.PI)) * 0.5 * st.moving;
          child.position.set(lx, 0.95 + bob, lz); child.rotation.set(sw, 0, 0); child.scale.set(0.16, 1, 0.16);
          child.updateMatrix(); tv.set(0, -0.5, 0);
          const m = new THREE.Matrix4().makeTranslation(lx, 0.95 + bob, lz).multiply(new THREE.Matrix4().makeRotationX(sw)).multiply(new THREE.Matrix4().makeTranslation(0, -0.47, 0)).multiply(new THREE.Matrix4().makeScale(0.14, 0.95, 0.14));
          parts.legs.setMatrixAt(i * 4 + l, new THREE.Matrix4().multiplyMatrices(root.matrix, m));
        }
        put(parts.rider, i, 0, 2.22 + bob, -0.08, 0.55, 0.92, 0.42, -0.05);
        put(parts.shield, i, -0.34, 2.18 + bob, 0.12, 0.12, 0.65, 0.46, Math.PI, 0.25);
        put(parts.helm, i, 0, 2.86 + bob, -0.08, 0.34, 0.44, 0.34, -lookUp * 0.6);
        const hm = new THREE.Vector3(0, 2.82 + bob, -0.1).applyMatrix4(root.matrix); heads[i].copy(hm);
        const hasTorch = i % 2 === 0;
        if (hasTorch) {
          put(parts.stick, i, 0.35, 2.6 + bob, 0.15, 0.05, 1.1, 0.05, 0.25, 0, -0.15);
          const fl = 0.18 + 0.05 * Math.sin(t * 17 + i * 3);
          put(parts.flame, i, 0.45, 3.2 + bob, 0.3, fl * torchOn, fl * 1.6 * torchOn, fl * torchOn, 0, t * 3 + i);
          torches[i].set(0.45, 3.25 + bob, 0.3).applyMatrix4(root.matrix);
          put(parts.lance, i, 0, -100, 0, 0.001, 0.001, 0.001);
          put(parts.banner, i, 0, -100, 0, 0.001, 0.001, 0.001);
        } else {
          put(parts.stick, i, 0, -100, 0, 0.001, 0.001, 0.001);
          put(parts.flame, i, 0, -100, 0, 0.001, 0.001, 0.001);
          torches[i].set(0, -1000, 0);
          put(parts.lance, i, -0.35, 3.0 + bob, 0.1, 0.06, 2.6, 0.06, 0.15);
          const wave = Math.sin(t * 5 + i) * 0.25;
          put(parts.banner, i, -0.35 - 0.0, 3.95 + bob, -0.15 + 0.1, 0.02, 0.45, 0.6, 0.15, wave);
        }
      }
      for (const k in parts) parts[k].instanceMatrix.needsUpdate = true;
    },
  };
}
