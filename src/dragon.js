import * as THREE from "three";
import { mulberry32, clamp, lerp } from "./util.js";

// Dragon local axes: forward +z, up +y, LEFT = +x, RIGHT = -x.
const V = () => new THREE.Vector3();

export function createDragon(scene) {
  const rng = mulberry32(99);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.75, metalness: 0.05, ...o });
  const mScale = M(0x7a1f1a), mBelly = M(0xb8642e, { roughness: 0.8 }), mDark = M(0x3d0f0d), mHorn = M(0xd8c9a8, { roughness: 0.6 });
  const mEye = new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffc23a, emissiveIntensity: 2.5 });
  const mBone = M(0x5a1714);
  const mIron = M(0x8fa0b5, { metalness: 0.78, roughness: 0.28, emissive: 0x16202e });
  const mMem = new THREE.MeshStandardMaterial({ color: 0x5e1714, side: THREE.DoubleSide, flatShading: true, roughness: 0.85, emissive: 0x1a0402 });
  const mMemIron = new THREE.MeshStandardMaterial({ color: 0x485668, side: THREE.DoubleSide, flatShading: true, roughness: 0.36, metalness: 0.72, emissive: 0x121b28 });
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const ico0 = new THREE.IcosahedronGeometry(1, 0);
  const cone = new THREE.ConeGeometry(1, 1, 5);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 6); 

  const root = new THREE.Group(); scene.add(root);
  const hips = new THREE.Group(); root.add(hips); // body pivot
  const mesh = (geo, mat, sx, sy, sz, x = 0, y = 0, z = 0, parent = hips) => {
    const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  };
  // body
  const chest = new THREE.Group(); hips.add(chest);
  mesh(ico, mScale, 1.25, 1.1, 1.5, 0, 0.1, -1.6);
  mesh(ico, mScale, 1.45, 1.25, 1.4, 0, 0.25, -0.2, chest);
  mesh(ico, mScale, 1.3, 1.2, 1.2, 0, 0.35, 1.1, chest);
  mesh(ico, mBelly, 1.0, 0.7, 2.6, 0, -0.45, -0.2, chest);
  // dorsal spikes along back
  for (let i = 0; i < 6; i++) { const s = mesh(cone, mDark, 0.18, 0.55, 0.3, 0, 1.45 - Math.abs(i - 2) * 0.08, -2.3 + i * 0.8, chest); s.rotation.x = -0.4; }

  // neck chain
  const neck = []; let parent = chest; const NN = 7;
  const neckBase = new THREE.Group(); neckBase.position.set(0, 0.7, 1.9); chest.add(neckBase); parent = neckBase;
  for (let i = 0; i < NN; i++) {
    const g = new THREE.Group(); g.position.z = i === 0 ? 0 : 0.62; parent.add(g);
    const r = lerp(0.76, 0.44, i / (NN - 1));
    mesh(ico, mScale, r, r * 0.92, 0.78, 0, 0, 0.3, g);
    mesh(ico0, mBelly, r * 0.72, r * 0.48, 0.72, 0, -r * 0.45, 0.3, g);
    const sp = mesh(cone, mDark, 0.1, 0.4, 0.18, 0, r * 0.9, 0.3, g); sp.rotation.x = -0.5;
    neck.push(g); parent = g;
  }
  // head
  const head = new THREE.Group(); head.position.z = 0.7; parent.add(head);
  mesh(ico, mScale, 0.62, 0.52, 0.75, 0, 0.05, 0.35, head);
  const snout = mesh(ico, mScale, 0.42, 0.32, 0.75, 0, 0.0, 1.05, head);
  mesh(ico0, mDark, 0.5, 0.12, 0.6, 0, 0.32, 0.6, head); // brow plate
  for (const s of [1, -1]) {
    const h1 = mesh(cone, mHorn, 0.12, 0.95, 0.12, s * 0.32, 0.45, -0.15, head); h1.rotation.set(-1.9, 0, s * -0.35);
    const h2 = mesh(cone, mHorn, 0.07, 0.5, 0.07, s * 0.45, 0.15, -0.05, head); h2.rotation.set(-1.7, 0, s * -0.9);
    mesh(ico0, mEye, 0.09, 0.07, 0.11, s * 0.33, 0.24, 0.62, head);
    mesh(ico0, mDark, 0.05, 0.05, 0.05, s * 0.16, 0.12, 1.75, head); // nostril
    for (let k = 0; k < 3; k++) { const tth = mesh(cone, mHorn, 0.035, 0.12, 0.035, s * 0.25, -0.2, 0.9 + k * 0.25, head); tth.rotation.x = Math.PI; }
  }
  const jaw = new THREE.Group(); jaw.position.set(0, -0.18, 0.25); head.add(jaw);
  mesh(ico, mBelly, 0.36, 0.14, 0.8, 0, -0.08, 0.7, jaw);
  mesh(ico0, mScale, 0.42, 0.14, 0.6, 0, -0.05, 0.45, jaw);
  const mouthTip = new THREE.Object3D(); mouthTip.position.set(0, -0.1, 1.85); head.add(mouthTip);
  const nostrilL = new THREE.Object3D(); nostrilL.position.set(0.16, 0.12, 1.8); head.add(nostrilL);
  const eyeL = new THREE.Object3D(); eyeL.position.set(0.33, 0.24, 0.65); head.add(eyeL);

  // tail chain
  const tail = []; parent = hips;
  const tailBase = new THREE.Group(); tailBase.position.set(0, 0.1, -2.6); hips.add(tailBase); parent = tailBase;
  const NT = 11;
  for (let i = 0; i < NT; i++) {
    const g = new THREE.Group(); g.position.z = i === 0 ? 0 : -0.75; parent.add(g);
    const r = lerp(0.85, 0.14, i / (NT - 1));
    mesh(ico, mScale, r, r * 0.88, 0.74, 0, 0, -0.35, g);
    const sp = mesh(cone, mDark, 0.06 + r * 0.12, 0.25 + r * 0.4, 0.15, 0, r * 0.85, -0.35, g); sp.rotation.x = -0.6;
    tail.push(g); parent = g;
  }
  const tip = mesh(cone, mDark, 0.3, 0.7, 0.08, 0, 0, -0.9, tail[NT - 1]); tip.rotation.x = -Math.PI / 2;

  // legs: [x, z, kneeSign]
  const legs = [];
  const L1 = 1.15, L2 = 1.1;
  for (const [x, z, s] of [[1.05, 1.3, -1], [-1.05, 1.3, -1], [0.95, -1.7, 1], [-0.95, -1.7, 1]]) {
    const hip = new THREE.Group(); hip.position.set(x, -0.3, z); hips.add(hip);
    mesh(ico, mScale, 0.42, 0.55, 0.42, 0, -0.3, 0, hip);
    mesh(cyl, mScale, 0.22, L1, 0.24, 0, -L1 / 2, 0, hip);
    const knee = new THREE.Group(); knee.position.y = -L1; hip.add(knee);
    mesh(cyl, mScale, 0.17, L2, 0.19, 0, -L2 / 2, 0, knee);
    const foot = new THREE.Group(); foot.position.y = -L2; knee.add(foot);
    mesh(ico0, mDark, 0.24, 0.12, 0.32, 0, 0, 0.12, foot);
    for (const cx of [-0.13, 0, 0.13]) { const c = mesh(cone, mHorn, 0.04, 0.22, 0.04, cx, -0.04, 0.42, foot); c.rotation.x = Math.PI / 2; }
    legs.push({ hip, knee, foot, s, x, z });
  }

  // wings
  function makeWing(side) { // side +1 = left (+x)
    const shoulder = new THREE.Group(); shoulder.position.set(side * 0.95, 0.95, 0.9); chest.add(shoulder);
    const arm = new THREE.Group(); shoulder.add(arm);
    const A = 2.4, F = 2.8;
    const ab = mesh(cyl, mBone, 0.16, A, 0.16, side * A / 2, 0, 0, arm); ab.rotation.z = Math.PI / 2;
    const elbow = new THREE.Group(); elbow.position.x = side * A; arm.add(elbow);
    const fb = mesh(cyl, mBone, 0.12, F, 0.12, side * F / 2, 0, 0, elbow); fb.rotation.z = Math.PI / 2;
    const wrist = new THREE.Group(); wrist.position.x = side * F; elbow.add(wrist);
    mesh(ico0, mHorn, 0.12, 0.12, 0.12, 0, 0, 0, wrist);
    const claw = mesh(cone, mHorn, 0.06, 0.35, 0.06, side * 0.15, 0.15, 0.1, wrist); claw.rotation.z = -side * 0.8;
    const fingers = [];
    const lens = [5.2, 5.6, 4.8, 3.9];
    const baseAng = [0.25, 0.75, 1.25, 1.75];
    for (let i = 0; i < 4; i++) {
      const fg = new THREE.Group(); wrist.add(fg);
      const L = lens[i];
      const b = mesh(cyl, mBone, 0.07, L, 0.07, side * L / 2, 0, 0, fg); b.rotation.z = Math.PI / 2;
      const tipO = new THREE.Object3D(); tipO.position.x = side * L; fg.add(tipO);
      fingers.push({ g: fg, tip: tipO, base: baseAng[i], L, bone: b });
    }
    const bodyBack = new THREE.Object3D(); bodyBack.position.set(side * 0.7, 0.75, -2.3); hips.add(bodyBack);
    // membrane dynamic geometry
    const MAXT = 24;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAXT * 9), 3));
    const mem = new THREE.Mesh(geo, mMem); mem.castShadow = true; mem.frustumCulled = false; root.add(mem);
    return { side, shoulder, arm, elbow, wrist, fingers, bodyBack, mem, geo, armBone: ab, foreBone: fb, A, F };
  }
  const wingL = makeWing(1), wingR = makeWing(-1);

  // arrows stuck in torn left wing
  const arrowGrp = [];
  const shaftG = new THREE.CylinderGeometry(0.025, 0.025, 1.1, 4);
  const mShaft = M(0x6b4a35), mFletch = M(0xd9d2c0);
  const addArrow = (parentG, x, y, z, rx, rz) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(rx, 0, rz); parentG.add(g);
    const s = new THREE.Mesh(shaftG, mShaft); s.position.y = 0.35; g.add(s);
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.01), mFletch); f.position.y = 0.8; g.add(f);
    arrowGrp.push(g); return g;
  };
  addArrow(wingL.elbow, 1.2, 0.05, -0.2, 0.5, -0.4);
  addArrow(wingL.fingers[1].g, 2.6, 0, -0.1, -0.6, 0.3);
  addArrow(wingL.fingers[2].g, 1.6, 0, 0, 0.3, 0.7);

  // iron plates for left wing (exactly 100)
  const NPL = 100;
  const plateGeo = new THREE.BoxGeometry(1, 0.065, 1);
  const plates = new THREE.InstancedMesh(plateGeo, new THREE.MeshStandardMaterial({ color: 0xeaf2fa, metalness: 0.72, roughness: 0.24, emissive: 0x1b2838, flatShading: true }), NPL);
  plates.castShadow = true; plates.frustumCulled = false; root.add(plates);
  const plateDefs = [];
  // triangles indices in membrane order; distribute plates by rows across the 4 finger panels + body panel
  for (let i = 0; i < NPL; i++) {
    const tri = i % 6; // 0..2 finger panels, 3 tip3-back, 4 back-shoulder, 5 shoulder-elbow
    const k = Math.floor(i / 6);
    const u = 0.18 + 0.78 * ((k * 0.618 + tri * 0.13) % 1);
    const v = rng() * 0.85 + 0.08;
    plateDefs.push({ tri, u, v, rot: (rng() - 0.5) * 0.3, s: 0.55 + rng() * 0.3 });
  }
  plateDefs.sort((a, b) => (a.tri === b.tri ? a.u - b.u : 0));
  const rivetTimes = new Float32Array(NPL);

  // scratch
  const tmpM = new THREE.Matrix4(), inv = new THREE.Matrix4(), mat4 = new THREE.Matrix4();
  const pW = V(), pE = V(), pS = V(), pB = V(), tips = [V(), V(), V(), V()], a = V(), b = V(), c = V(), n = V(), t1 = V(), t2 = V();
  const qq = new THREE.Quaternion(), sc = V(), pp = V(), col = new THREE.Color();

  function localPos(obj, out) { out.setFromMatrixPosition(obj.matrixWorld).applyMatrix4(inv); return out; }

  function poseWing(w, p, t) {
    // p: { raise, sweep, fold, spread }
    const s = w.side;
    w.shoulder.rotation.set(0, s * p.sweep, s * p.raise);
    w.elbow.rotation.set(0, s * 0.15 - s * p.fold * 2.5, 0);
    w.wrist.rotation.set(0, s * (p.fold * 2.7), p.wristTwist || 0);
    for (let i = 0; i < 4; i++) {
      const f = w.fingers[i];
      const ang = f.base * (0.25 + 0.75 * p.spread) * (1 - p.fold * 0.85);
      f.g.rotation.set(0, s * ang, s * (p.droop || 0) * (i + 1) * 0.05);
    }
  }

  function buildMembrane(w, mode, t) {
    // mode: 'whole' | 'torn' | 'iron'
    localPos(w.wrist, pW); localPos(w.elbow, pE); localPos(w.shoulder, pS); localPos(w.bodyBack, pB);
    for (let i = 0; i < 4; i++) localPos(w.fingers[i].tip, tips[i]);
    const arr = w.geo.attributes.position.array; let o = 0;
    const tri = (A, B, C) => { arr[o++] = A.x; arr[o++] = A.y; arr[o++] = A.z; arr[o++] = B.x; arr[o++] = B.y; arr[o++] = B.z; arr[o++] = C.x; arr[o++] = C.y; arr[o++] = C.z; };
    const mid = V();
    const scallop = (A, B, depth, out) => out.copy(A).add(B).multiplyScalar(0.5).lerp(pW, depth);
    const m1 = V(), m2 = V(), r1 = V(), r2 = V();
    for (let i = 0; i < 3; i++) {
      const A = tips[i], B = tips[i + 1];
      if (mode === "torn" && i === 1) {
        // ragged hole: only near-wrist sliver
        r1.copy(pW).lerp(A, 0.45); r2.copy(pW).lerp(B, 0.3); m1.copy(r1).lerp(r2, 0.5).lerp(pW, -0.2);
        tri(pW, r1, m1); tri(pW, m1, r2);
        continue;
      }
      if (mode === "torn" && i === 2) {
        r1.copy(pW).lerp(A, 0.75); m1.copy(A).lerp(B, 0.5).lerp(pW, 0.55);
        tri(pW, r1, m1); tri(pW, m1, B);
        continue;
      }
      scallop(A, B, 0.22, m1);
      tri(pW, A, m1); tri(pW, m1, B);
    }
    scallop(tips[3], pB, 0.25, m2);
    tri(pW, tips[3], m2); tri(pW, m2, pB);
    tri(pW, pB, pS); tri(pW, pS, pE);
    while (o < arr.length) arr[o++] = 0;
    w.geo.attributes.position.needsUpdate = true;
    w.geo.computeVertexNormals();
    w.mem.material = mode === "iron" ? mMemIron : mMem;
  }

  function placePlates(w, count, t, hot) {
    // triangles for plate panels
    const T = [[pW, tips[0], tips[1]], [pW, tips[1], tips[2]], [pW, tips[2], tips[3]], [pW, tips[3], pB], [pW, pB, pS], [pW, pS, pE]];
    for (let i = 0; i < NPL; i++) {
      const d = plateDefs[i];
      const [A, B, C] = T[d.tri];
      // point: along wrist->edge by u, across by v
      a.copy(A).lerp(B, d.u); b.copy(A).lerp(C, d.u); pp.copy(a).lerp(b, d.v);
      t1.copy(B).sub(A).normalize(); t2.copy(C).sub(A); n.crossVectors(t1, t2).normalize();
      if (n.y < 0) n.negate();
      pp.addScaledVector(n, 0.04 + (i % 3) * 0.012);
      const t3 = V().crossVectors(t1, n).normalize();
      mat4.makeBasis(t1, n, t3);
      qq.setFromRotationMatrix(mat4);
      const vis = i < count ? 1 : 0;
      const grow = clamp((count - i) * 1.0, 0, 1);
      const len = (C.distanceTo(A) + B.distanceTo(A)) * 0.5;
      sc.set(d.s * len * 0.28 * grow, 1.2, d.s * len * 0.24 * grow);
      if (!vis) sc.set(0.0001, 0.0001, 0.0001);
      tmpM.compose(pp, qq, sc);
      plates.setMatrixAt(i, tmpM);
      const heat = hot ? clamp(1 - (count - i) / 6, 0, 1) : 0;
      const tint = 0.84 + ((i * 37) % 10) * 0.018;
      col.setRGB(tint + heat * 1.4, tint * 1.04 + heat * 0.38, tint * 1.12 - heat * 0.55);
      plates.setColorAt(i, col);
    }
    plates.instanceMatrix.needsUpdate = true;
    if (plates.instanceColor) plates.instanceColor.needsUpdate = true;
  }

  const api = {
    root, hips, head, jaw, mouthTip, nostrilL, eyeL, wingL, wingR, plates, arrows: arrowGrp, mEye,
    mouthWorld: V(), eyeWorld: V(), nostrilWorld: V(), wingTipWorld: V(), headWorld: V(), shoulderLWorld: V(), wingMidLWorld: V(),
    update(P, t) {
      root.position.set(P.pos[0], P.pos[1], P.pos[2]);
      root.rotation.set(P.pitch || 0, P.yaw || 0, P.roll || 0, "YXZ");
      const breath = Math.sin(t * (P.breathRate || 1.6)) * 0.5 + 0.5;
      hips.position.y = P.bodyY + breath * 0.04;
      hips.rotation.set(P.bodyPitch || 0, 0, P.bodyRoll || 0);
      chest.scale.set(1 + breath * 0.03 * (P.breathAmt ?? 1), 1 + breath * 0.04 * (P.breathAmt ?? 1), 1);
      // neck: distribute
      for (let i = 0; i < NN; i++) {
        const k = i / (NN - 1);
        const sway = Math.sin(t * 0.9 - i * 0.6) * 0.03 * (P.idle ?? 1);
        neck[i].rotation.set(-(P.neckLift * (1 - k * 0.6)) / NN * 1.6 + (P.neckCurl || 0) * k * 0.25, (P.neckYaw || 0) / NN + sway, 0);
      }
      head.rotation.set(P.headPitch || 0, (P.headYaw || 0), P.headRoll || 0);
      jaw.rotation.x = P.jaw || 0;
      for (let i = 0; i < NT; i++) {
        tail[i].rotation.set((P.tailLift || 0) / NT + 0.02, Math.sin(t * (P.tailRate || 1.0) - i * 0.55) * (P.tailAmp ?? 0.08) + (P.tailCurl || 0) / NT, 0);
      }
      const eg = P.eye ?? 1; mEye.emissiveIntensity = 0.1 + 2.6 * eg;
      // legs IK (relative to ground y=0 in root space)
      for (const L of legs) {
        const hY = hips.position.y - 0.3 + (L.z > 0 ? Math.sin(P.bodyPitch || 0) * 1.3 : -Math.sin(P.bodyPitch || 0) * 1.7);
        const h = Math.max(0.3, hY);
        const f = (P.legReach || 0.25) * (L.s > 0 ? -1 : 1);
        let d = Math.hypot(h, f); d = Math.min(d, L1 + L2 - 0.02);
        const th = Math.atan2(-f, h);
        const a1 = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
        const inner = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
        const tu = th + L.s * a1, tl = -L.s * (Math.PI - inner);
        const tk = P.tuck || 0;
        L.hip.rotation.x = lerp(tu, L.s > 0 ? 0.9 : -0.9, tk);
        L.knee.rotation.x = lerp(tl, L.s > 0 ? -1.6 : 1.6, tk);
        L.foot.rotation.x = -(L.hip.rotation.x + L.knee.rotation.x) * (1 - tk);
      }
      poseWing(wingL, P.wingL, t); poseWing(wingR, P.wingR, t);
      root.updateMatrixWorld(true);
      inv.copy(root.matrixWorld).invert();
      buildMembrane(wingR, "whole", t);
      const modeL = P.ironWing ? "iron" : "torn";
      buildMembrane(wingL, modeL, t);
      for (const g of arrowGrp) g.visible = !P.ironWing;
      const bMat = P.ironWing ? mIron : mBone;
      wingL.armBone.material = bMat;
      wingL.foreBone.material = bMat;
      for (const f of wingL.fingers) f.bone.material = bMat;
      plates.visible = !!P.ironWing;
      if (P.ironWing) placePlates(wingL, Math.round(P.plates ?? 100), t, P.hotPlates);
      api.mouthWorld.setFromMatrixPosition(mouthTip.matrixWorld);
      api.eyeWorld.setFromMatrixPosition(eyeL.matrixWorld);
      api.nostrilWorld.setFromMatrixPosition(nostrilL.matrixWorld);
      api.wingTipWorld.setFromMatrixPosition(wingL.fingers[1].tip.matrixWorld);
      api.headWorld.setFromMatrixPosition(head.matrixWorld);
      api.shoulderLWorld.setFromMatrixPosition(wingL.shoulder.matrixWorld);
      api.wingMidLWorld.setFromMatrixPosition(wingL.wrist.matrixWorld);
      api.headForward = V().set(0, 0, 1).transformDirection(head.matrixWorld);
    },
    plateWorld(i, out) { plates.getMatrixAt(i, tmpM); out.setFromMatrixPosition(tmpM).applyMatrix4(root.matrixWorld); return out; },
  };
  return api;
}

export function wingPose(raise = 0, sweep = 0, fold = 0, spread = 1, droop = 0) { return { raise, sweep, fold, spread, droop }; }
