import * as THREE from "three";
import { clamp, lerp, easeOut, easeIn } from "./util.js";

// Smith: local forward +z, right = -x.
export function createSmith(scene) {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.85, ...o });
  const mSkin = M(0xc98e6a), mTunic = M(0x4b5a3a), mApron = M(0x5a3a26), mBoot = M(0x2a1d16), mBeard = M(0xd9d4cc), mPants = M(0x3a3430);
  const mIron = M(0x3a3e45, { metalness: 0.8, roughness: 0.4 }), mWood = M(0x6b4a35), mCap = M(0x6b2a1e);
  const ico = new THREE.IcosahedronGeometry(1, 1), ico0 = new THREE.IcosahedronGeometry(1, 0);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 7), box = new THREE.BoxGeometry(1, 1, 1), cone = new THREE.ConeGeometry(1, 1, 6);
  const root = new THREE.Group(); scene.add(root);
  const mk = (geo, mat, sx, sy, sz, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const pelvis = new THREE.Group(); pelvis.position.y = 0.92; root.add(pelvis);
  const legs = [];
  for (const s of [1, -1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.13, 0, 0); pelvis.add(hip);
    mk(cyl, mPants, 0.1, 0.48, 0.11, 0, -0.24, 0, hip);
    const knee = new THREE.Group(); knee.position.y = -0.47; hip.add(knee);
    mk(cyl, mPants, 0.085, 0.42, 0.09, 0, -0.21, 0, knee);
    mk(box, mBoot, 0.15, 0.14, 0.3, 0, -0.42, 0.05, knee);
    legs.push({ hip, knee });
  }
  const torso = new THREE.Group(); pelvis.add(torso);
  mk(cyl, mTunic, 0.28, 0.66, 0.22, 0, 0.33, 0, torso).geometry = new THREE.CylinderGeometry(1.1, 0.95, 1, 7);
  mk(box, mApron, 0.42, 0.75, 0.04, 0, 0.12, 0.23, torso);
  mk(cyl, M(0x2a1d16), 0.29, 0.06, 0.23, 0, 0.05, 0, torso);
  const neck = new THREE.Group(); neck.position.y = 0.68; torso.add(neck);
  const head = new THREE.Group(); head.position.y = 0.18; neck.add(head);
  mk(ico, mSkin, 0.13, 0.15, 0.14, 0, 0, 0, head);
  mk(cone, mBeard, 0.115, 0.22, 0.085, 0, -0.125, 0.035, head).rotation.x = Math.PI - 0.12;
  mk(ico0, mBeard, 0.095, 0.032, 0.045, 0, -0.025, 0.105, head); // moustache
  mk(cone, mSkin, 0.03, 0.08, 0.03, 0, 0.02, 0.15, head).rotation.x = Math.PI / 2;
  mk(ico, mCap, 0.145, 0.08, 0.15, 0, 0.1, -0.01, head);
  mk(ico0, M(0x111111), 0.018, 0.018, 0.018, 0.05, 0.04, 0.125, head);
  mk(ico0, M(0x111111), 0.018, 0.018, 0.018, -0.05, 0.04, 0.125, head);
  const arms = {};
  for (const [name, s] of [["L", 1], ["R", -1]]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.33, 0.6, 0); torso.add(sh);
    mk(ico, mTunic, 0.11, 0.11, 0.11, 0, 0, 0, sh);
    mk(cyl, mSkin, 0.065, 0.32, 0.07, 0, -0.16, 0, sh);
    const el = new THREE.Group(); el.position.y = -0.31; sh.add(el);
    mk(cyl, mSkin, 0.055, 0.3, 0.06, 0, -0.15, 0, el);
    const hand = new THREE.Group(); hand.position.y = -0.31; el.add(hand);
    mk(ico0, mSkin, 0.06, 0.07, 0.06, 0, 0, 0, hand);
    arms[name] = { sh, el, hand };
  }
  // hammer in right hand (head along -y beyond hand when arm forward)
  const hammer = new THREE.Group(); arms.R.hand.add(hammer);
  hammer.rotation.x = 0.25;
  mk(cyl, mWood, 0.022, 0.52, 0.022, 0, -0.22, 0, hammer);
  const hHead = mk(box, mIron, 0.095, 0.095, 0.23, 0, -0.45, 0.04, hammer);
  const hammerHead = new THREE.Object3D(); hammerHead.position.set(0, -0.45, 0.12); hammer.add(hammerHead);
  // tongs in left hand
  const tongs = new THREE.Group(); arms.L.hand.add(tongs); tongs.rotation.x = 0.2;
  mk(box, mIron, 0.02, 0.5, 0.02, 0.015, -0.25, 0, tongs);
  mk(box, mIron, 0.02, 0.5, 0.02, -0.015, -0.25, 0, tongs);

  const api = {
    root, head, hammer, hammerHead, tongs, arms, pelvis, torso,
    headWorld: new THREE.Vector3(), hammerWorld: new THREE.Vector3(),
    update(P, t) {
      root.position.set(P.pos[0], P.pos[1] || 0, P.pos[2]);
      root.rotation.y = P.yaw || 0;
      const br = Math.sin(t * 1.9) * 0.012;
      const crouch = P.crouch || 0;
      pelvis.position.y = 0.92 - crouch * 0.18 + br * 0.5;
      for (const [i, L] of legs.entries()) { L.hip.rotation.x = -crouch * 0.5 + (P.step || 0) * (i ? 1 : -1); L.knee.rotation.x = crouch * 0.9; }
      torso.rotation.set((P.lean || 0) + br, P.twist || 0, 0);
      head.rotation.set(-(P.lookUp || 0), P.headYaw || 0, 0);
      // right arm: sh angle negative = forward/up
      arms.R.sh.rotation.set(P.rSh ?? -0.5, 0, -(P.rOut ?? 0.15));
      arms.R.el.rotation.set(P.rEl ?? -0.6, 0, 0);
      arms.L.sh.rotation.set(P.lSh ?? -0.6, 0, P.lOut ?? 0.25);
      arms.L.el.rotation.set(P.lEl ?? -0.9, 0, 0);
      tongs.visible = P.tongs !== false;
      hammer.visible = P.hammer !== false;
      root.updateMatrixWorld(true);
      api.headWorld.setFromMatrixPosition(head.matrixWorld);
      api.hammerWorld.setFromMatrixPosition(hammerHead.matrixWorld);
    },
  };
  return api;
}

// strike pose for right arm given sorted strike times (contact moments)
export function strikeArm(t, strikes, tempo = 0.5) {
  let prev = -1e9, next = 1e9;
  for (const s of strikes) { if (s <= t) prev = s; else { next = s; break; } }
  const rest = { rSh: -0.75, rEl: -0.55, lean: 0.12 };
  let sh = rest.rSh, el = rest.rEl, lean = rest.lean;
  const up = Math.min(tempo, (next - prev) * 0.6);
  if (next - t < up) { // raise then slam
    const k = 1 - (next - t) / up;
    if (k < 0.7) { const u = easeOut(k / 0.7); sh = lerp(-0.75, -2.5, u); el = lerp(-0.55, -1.5, u); lean = lerp(0.12, -0.08, u); }
    else { const u = easeIn((k - 0.7) / 0.3); sh = lerp(-2.5, -1.0, u); el = lerp(-1.5, -0.3, u); lean = lerp(-0.08, 0.22, u); }
  } else if (t - prev < 0.3) { // rebound
    const u = (t - prev) / 0.3; sh = lerp(-1.0, -0.75, easeOut(u)) - Math.sin(u * Math.PI) * 0.15; el = lerp(-0.3, -0.55, u); lean = lerp(0.22, 0.12, u);
  }
  return { rSh: sh, rEl: el, lean };
}
