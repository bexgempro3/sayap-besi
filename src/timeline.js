import * as THREE from "three";
import { H, PAL } from "./world.js";
import { wingPose } from "./dragon.js";
import { strikeArm } from "./tomas.js";
import { NK, knightState } from "./knights.js";
import { clamp, lerp, smooth, easeInOut, easeOut, easeIn, range, flicker, hit, noise1, mulberry32 } from "./util.js";

export const DUR = 152.0;
export const OFF = 2.0; // narration.wav starts at film t = 2.0s

const S1_HITS = [5.5, 7.6, 9.7, 11.8, 13.8];
const S2_HITS = [14.8, 16.0, 17.2, 18.2];
const S7_HITS = [74.4, 75.5, 76.6];
const S8_RIVETS = [78.6, 79.8, 81.0, 82.2, 84.2, 85.4, 86.6, 87.8];
const S11_FINAL = [106.4];
const S14_HITS = [143.4, 145.0, 146.6];
const ALL_ANVIL = [...S1_HITS, ...S2_HITS, ...S7_HITS, ...S14_HITS];
const FLAP_TIMES = [116.4, 118.0, 121.0, 123.6, 125.4, 127.0, 129.0, 131.0, 134.0];
const ARROW_PINGS = [127.9, 128.3, 128.7, 129.1];

export const EVENTS = [
  ...S1_HITS.map((t) => ({ t, type: "anvil_distant", v: 0.45, pan: 0.05 })),
  ...S2_HITS.map((t, i) => ({ t, type: "anvil_hit", v: i === 3 ? 1.0 : 0.85, pan: -0.05 })),
  { t: 23.8, type: "blizzard_swell", v: 0.9, pan: 0.0 },
  { t: 29.4, type: "dragon_fall", v: 0.95, pan: -0.25 },
  { t: 32.0, type: "dragon_crash", v: 1.0, pan: 0.0 },
  { t: 32.5, type: "snow_wipe", v: 0.85, pan: 0.15 },
  { t: 35.8, type: "dragon_breath", v: 0.75, pan: 0.08 },
  { t: 36.8, type: "dragon_growl", v: 0.85, pan: 0.0 },
  { t: 38.6, type: "dragon_breath", v: 0.65, pan: 0.05 },
  { t: 40.6, type: "wing_flutter", v: 0.7, pan: -0.25 },
  { t: 43.2, type: "wing_flutter", v: 0.6, pan: -0.2 },
  { t: 46.4, type: "hammer_raise", v: 0.7, pan: 0.12 },
  { t: 49.0, type: "dragon_growl", v: 0.6, pan: -0.1 },
  { t: 52.8, type: "dragon_breath", v: 0.6, pan: 0.0 },
  { t: 57.5, type: "dragon_breath", v: 0.55, pan: 0.0 },
  { t: 60.5, type: "dragon_breath", v: 0.5, pan: 0.0 },
  { t: 71.4, type: "fire_breath", v: 1.0, pan: -0.2 },
  ...S7_HITS.map((t) => ({ t, type: "anvil_hit", v: 0.9, pan: 0.1 })),
  { t: 77.3, type: "spark_flash", v: 0.8, pan: 0.0 },
  ...S8_RIVETS.map((t, i) => ({ t, type: "rivet_hit", v: 0.8, pan: i % 2 ? 0.15 : -0.15 })),
  { t: 92.6, type: "war_horn", v: 1.0, pan: 0.1 },
  { t: 94.5, type: "knights_march", v: 0.75, pan: 0.2 },
  { t: 97.5, type: "war_horn", v: 0.75, pan: -0.1 },
  { t: 99.5, type: "knights_march", v: 0.9, pan: -0.1 },
  { t: 103.0, type: "knights_march", v: 0.85, pan: 0.1 },
  { t: 106.4, type: "anvil_final", v: 1.0, pan: 0.0 },
  { t: 106.45, type: "spark_flash", v: 0.85, pan: 0.0 },
  { t: 112.6, type: "wing_unfold", v: 0.9, pan: 0.0 },
  { t: 116.4, type: "iron_flap", v: 1.0, pan: -0.1 },
  { t: 116.5, type: "snow_blast", v: 0.85, pan: 0.15 },
  { t: 118.0, type: "iron_flap", v: 1.0, pan: 0.1 },
  { t: 118.1, type: "snow_blast", v: 0.95, pan: -0.15 },
  { t: 121.0, type: "iron_flap", v: 0.95, pan: 0.0 },
  { t: 123.6, type: "iron_flap", v: 0.9, pan: 0.05 },
  { t: 125.4, type: "iron_flap", v: 0.95, pan: -0.05 },
  { t: 127.0, type: "iron_flap", v: 0.85, pan: 0.05 },
  ...ARROW_PINGS.map((t, i) => ({ t, type: "arrow_volley", v: 0.9, pan: -0.25 + i * 0.16 })),
  { t: 129.0, type: "iron_flap", v: 0.85, pan: 0.0 },
  { t: 131.0, type: "iron_flap", v: 0.8, pan: 0.0 },
  { t: 132.0, type: "cloud_burst", v: 0.95, pan: 0.0 },
  { t: 133.4, type: "sunrise_swell", v: 1.0, pan: 0.0 },
  { t: 134.0, type: "iron_flap", v: 0.75, pan: 0.0 },
  ...S14_HITS.map((t, i) => ({ t, type: "anvil_hit", v: 0.75 - i * 0.1, pan: 0.0 })),
  { t: 147.2, type: "end_chord", v: 0.85, pan: 0.0 },
].sort((a, b) => a.t - b.t);

// Flight spline for S13 signature shot (121.5s .. 138.0s)
const FLIGHT_PTS = [
  new THREE.Vector3(1.5, 0.4, 10.5),
  new THREE.Vector3(6.0, 5.5, 19.0),
  new THREE.Vector3(15.5, 11.5, 34.0),
  new THREE.Vector3(24.0, 14.5, 52.0),
  new THREE.Vector3(28.5, 22.0, 74.0),
  new THREE.Vector3(33.0, 48.0, 105.0),
  new THREE.Vector3(41.0, 66.0, 148.0),
  new THREE.Vector3(54.0, 78.0, 210.0),
];
const flightCurve = new THREE.CatmullRomCurve3(FLIGHT_PTS, false, "catmullrom", 0.45);

const V3 = () => new THREE.Vector3();
const cNightTop = new THREE.Color(0x060b16), cNightHor = new THREE.Color(0x1e2f4a);
const cStormTop = new THREE.Color(0x0c1322), cStormHor = new THREE.Color(0x3a4a63);
const cDawnTop = new THREE.Color(0x28436e), cDawnHor = new THREE.Color(0xf6b26b);
const cMornTop = new THREE.Color(0x3a6499), cMornHor = new THREE.Color(0xfde2b8);
const cMoonKey = new THREE.Color(0x8fa9d6), cSunKey = new THREE.Color(0xffc98b);
const cFogNight = new THREE.Color(0x0e1626), cFogStorm = new THREE.Color(0x28364c), cFogDawn = new THREE.Color(0x9a7a6a);

export function createTimeline({ world, dragon, tomas, knights, fx, overlay, cues, mode }) {
  const { camera, scene, skyU, snowU, smokeU, hemi, key, forgeLight, anvilLight, fxLight, torchLight, mats, signBoard, clouds, cloudMat } = world;
  const vA = V3(), vB = V3(), vC = V3(), vD = V3(), camP = V3(), camT = V3(), anvilPt = new THREE.Vector3(-0.15, 1.02, 0.2), hearthPt = new THREE.Vector3(-2.3, 1.15, -1.6);
  const kSt = { pos: V3(), yaw: 0, moving: 0, u: 0 };
  const rng = mulberry32(404);
  const arrowDefs = Array.from({ length: fx.NA }, (_, i) => ({
    tHit: ARROW_PINGS[i % ARROW_PINGS.length] + (Math.floor(i / 4) * 0.09) - 0.08,
    dx: (rng() - 0.5) * 4.0, dy: (rng() - 0.5) * 1.4, dz: (rng() - 0.5) * 4.0,
    rx: (rng() - 0.5) * 14, ry: 4 + rng() * 8, rz: (rng() - 0.5) * 10,
    kn: i % NK,
  }));

  function setCam(px, py, pz, tx, ty, tz, fov = 40) {
    camP.set(px, py, pz); camT.set(tx, ty, tz);
    camera.fov = fov; camera.updateProjectionMatrix();
  }

  function findSub(t) {
    const vt = t - OFF;
    if (vt < 0) return null;
    for (const c of cues) if (vt >= c.s && vt <= c.e) return c.text;
    return null;
  }

  // Optional turntable / hero sheet mode for Look-Dev (?mode=sheet, t = 0,1,2,3)
  function renderSheet(t) {
    fx.begin();
    const idx = Math.floor(t) % 4;
    skyU.uTop.value.copy(cNightTop); skyU.uHor.value.copy(cNightHor);
    skyU.uSun.value = idx === 2 ? 0.8 : 0.0; skyU.uStars.value = idx === 2 ? 0.1 : 1.0; skyU.uMoon.value = idx === 2 ? 0 : 1;
    scene.fog.color.copy(idx === 2 ? cFogDawn : cFogNight); scene.fog.density = 0.004;
    hemi.intensity = idx === 2 ? 0.85 : 0.55;
    key.color.copy(idx === 2 ? cSunKey : cMoonKey); key.intensity = idx === 2 ? 2.2 : 1.1;
    key.position.set(16, 22, 18); key.target.position.set(0, 1, 6);
    forgeLight.intensity = 38; anvilLight.intensity = 10; fxLight.intensity = 0; torchLight.intensity = 0;
    snowU.uT.value = 12; snowU.uDensity.value = 0.25; smokeU.uT.value = 12;
    dragon.root.visible = idx === 1 || idx === 2;
    tomas.root.visible = idx === 0 || idx === 2;
    knights.group.visible = idx === 3;
    if (idx === 0) { // Tomas at forge
      tomas.update({ pos: [0.15, 0, -0.68], yaw: 0, ...strikeArm(14.8, [14.8]), tongs: true, hammer: true }, 14.8);
      fx.sparks(14.84, 14.8, anvilPt, 55, 1.1, 1);
      setCam(1.9, 1.85, 2.35, -0.25, 1.25, -0.45, 36);
    } else if (idx === 1) { // Dragon torn left wing hero
      dragon.update({
        pos: [0.5, 0, 8.2], yaw: 2.35, bodyY: 1.55, neckLift: 0.45, neckYaw: 0.25, headPitch: 0.1, jaw: 0.12, eye: 1.0,
        wingL: wingPose(0.28, -0.1, 0.05, 0.95, 0.15), wingR: wingPose(0.35, 0.35, 0.72, 0.5), ironWing: false,
      }, 42);
      setCam(-9.2, 4.6, 13.8, -1.2, 1.7, 7.6, 40);
    } else if (idx === 2) { // Dragon full Iron Wing + Tomas
      dragon.update({
        pos: [1.2, 0, 9.5], yaw: 0.35, bodyY: 2.2, neckLift: 0.65, headPitch: -0.15, jaw: 0.2, eye: 1.0,
        wingL: wingPose(0.42, -0.1, 0.0, 1.0), wingR: wingPose(0.38, -0.1, 0.0, 1.0), ironWing: true, plates: 100, hotPlates: false,
      }, 115);
      tomas.update({ pos: [-3.5, 0, 5.2], yaw: 0.4, rSh: -2.2, rEl: -0.4, tongs: false }, 115);
      setCam(-8.5, 5.5, 22.5, 1.2, 2.8, 9.2, 42);
    } else { // Knights with torches
      knights.update(98.5, 0.1, 1);
      knightState(98.5, 1, kSt);
      torchLight.position.copy(kSt.pos).add(new THREE.Vector3(0, 4, 2)); torchLight.intensity = 45;
      setCam(kSt.pos.x - 7.5, kSt.pos.y + 3.2, kSt.pos.z + 6.5, kSt.pos.x + 1.5, kSt.pos.y + 2.2, kSt.pos.z - 2.0, 38);
    }
    fx.end();
    camera.position.copy(camP); camera.lookAt(camT);
    snowU.uCam.value.copy(camP);
    world.renderer.render(scene, camera);
    overlay.draw(t, camera, { glows: [{ p: hearthPt, c: [255, 135, 45], r: 160, a: 0.45 }], bars: 0, title: 0, sub: `MODEL SHEET #${idx + 1}`, subA: 0.9 });
  }

  return function render(t) {
    if (mode === "sheet") { renderSheet(t); return; }

    fx.begin();
    for (let i = 0; i < fx.NA; i++) fx.setArrow(i, vA, vB, 0, false);

    // ---------- global atmosphere & time-of-day ----------
    const storm = smooth(22.0, 29.5, t) * (1 - smooth(33.8, 42.0, t));
    const dawnSky = smooth(129.0, 134.8, t);
    const morn = smooth(135.5, 141.5, t);
    const inClouds = smooth(131.6, 132.7, t) * (1 - smooth(133.2, 134.1, t));

    skyU.uTop.value.copy(cNightTop).lerp(cStormTop, storm).lerp(cDawnTop, dawnSky).lerp(cMornTop, morn);
    skyU.uHor.value.copy(cNightHor).lerp(cStormHor, storm).lerp(cDawnHor, dawnSky).lerp(cMornHor, morn);
    skyU.uSunDir.value.set(0.18, lerp(0.02, 0.16, morn), 1.0).normalize();
    skyU.uSun.value = clamp(dawnSky * 1.15, 0, 1);
    skyU.uStars.value = clamp(1 - storm * 0.85 - dawnSky * 1.3, 0, 1);
    skyU.uMoon.value = clamp(1 - storm * 0.9 - dawnSky * 1.4, 0, 1);

    scene.fog.color.copy(cFogNight).lerp(cFogStorm, storm).lerp(cFogDawn, dawnSky * 0.85);
    scene.fog.density = lerp(0.0055, 0.015, storm) * (1 - dawnSky * 0.55) + inClouds * 0.025;
    cloudMat.color.setHex(0xc9d2e0).lerp(new THREE.Color(0xffd2a0), dawnSky * 0.8);
    cloudMat.emissive.setHex(0x161d2c).lerp(new THREE.Color(0x5a341e), dawnSky * 0.9);
    clouds.visible = t > 118.0;

    // lights
    hemi.color.setHex(0x5d7ba3).lerp(new THREE.Color(0xffc994), dawnSky * 0.85);
    hemi.groundColor.setHex(0x1a1e28).lerp(new THREE.Color(0x503a2d), dawnSky * 0.7);
    hemi.intensity = lerp(0.36, 0.82, dawnSky);
    key.color.copy(cMoonKey).lerp(cSunKey, dawnSky);
    key.intensity = lerp(0.95, 2.5, dawnSky) * (1 - storm * 0.35);

    const flk = flicker(t, 1.3);
    const fireBoost = smooth(71.3, 71.8, t) * (1 - smooth(73.9, 74.7, t));
    forgeLight.intensity = (26 + fireBoost * 65) * flk;
    mats.coals.emissiveIntensity = (2.2 + fireBoost * 5.0) * flk;
    const hitGlow = ALL_ANVIL.reduce((m, s) => Math.max(m, hit(t, s, 0.02, 0.55)), 0) + hit(t, 106.4, 0.02, 0.8);
    anvilLight.intensity = 4 + hitGlow * 28;
    mats.hotBar.emissiveIntensity = 1.6 + hitGlow * 3.0;
    fxLight.intensity = 0;
    torchLight.intensity = 0;

    // snow & wind
    const windStr = 1.4 + storm * 9.5 + hit(t, 116.4, 0.1, 1.4) * 8 + hit(t, 118.0, 0.1, 1.6) * 11;
    snowU.uT.value = t;
    snowU.uWind.value.set(windStr, 0, 0.5 + storm * 2.2);
    snowU.uFall.value = 1.1 + storm * 3.0;
    snowU.uDensity.value = clamp((0.36 + storm * 0.64) * (1 - dawnSky * 0.88), 0.03, 1.0);
    snowU.uSize.value = 1.0 + storm * 0.45;
    snowU.uCol.value.setHex(0xdde6f2).lerp(new THREE.Color(0xffe6c8), dawnSky * 0.6);
    smokeU.uT.value = t;
    smokeU.uWind.value.set(1.0 + storm * 3.2, 0, 0.35 + storm * 0.8);
    smokeU.uCol.value.setHex(0x6e788a).lerp(new THREE.Color(0xd8b89a), dawnSky * 0.7);

    // forge swinging sign reaction (wind + crash + flaps)
    const signExc = 0.08 + storm * 0.55 + hit(t, 32.0, 0.08, 2.2) * 0.85 + hit(t, 116.4, 0.08, 1.4) * 0.7 + hit(t, 118.0, 0.08, 1.8) * 0.9;
    signBoard.rotation.z = Math.sin(t * 4.2) * signExc;

    // ambient forge embers
    fx.embers(t, hearthPt, 42, 1.6, 17);
    if (t < 4.5 || t > 145.5) fx.embers(t, new THREE.Vector3(0, 0.5, 4), 36, 9.0, 29);

    // ---------- character default states ----------
    let dVis = false;
    let camMode = null; // deferred camera tracking dragon world joints after dragon.update()
    const dP = {
      pos: [1.6, 0, 9.2], yaw: 3.02, pitch: 0, roll: 0, bodyY: 1.5, bodyPitch: 0, bodyRoll: 0,
      neckLift: 0.3, neckYaw: 0, neckCurl: 0.1, headPitch: 0.05, headYaw: 0, headRoll: 0, jaw: 0.04,
      tailLift: 0, tailCurl: 0.4, tailAmp: 0.06, eye: 1.0, tuck: 0, breathRate: 1.5, breathAmt: 1,
      wingL: wingPose(0.2, 0.1, 0.3, 0.85, 0.2), wingR: wingPose(0.35, 0.35, 0.78, 0.5),
      ironWing: false, plates: 0, hotPlates: false,
    };
    let tVis = true;
    const tP = { pos: [0.15, 0, -0.68], yaw: 0, crouch: 0, step: 0, lean: 0.1, twist: 0, lookUp: 0, headYaw: 0, rSh: -0.75, rEl: -0.55, lSh: -0.65, lEl: -0.85, tongs: true, hammer: true };

    let kVis = t >= 89.0;
    let kLookUp = 0, kTorchOn = 1;

    // overlay state
    const ov = { glows: [], gust: 0, flash: 0, flashC: "255,175,85", white: 0, black: 0, bars: 1, title: 0, titleY: 310, sub: findSub(t), subA: 1 };
    ov.glows.push({ p: hearthPt, c: [255, 138, 42], r: 155 + fireBoost * 130, a: (0.42 + fireBoost * 0.45) * flk });

    // ---------- anvil sparks helper ----------
    for (let i = 0; i < ALL_ANVIL.length; i++) {
      const te = ALL_ANVIL[i];
      if (t >= te && t <= te + 1.0) fx.sparks(t, te, anvilPt, te > 70 && te < 78 ? 65 : 46, 1.05, i + 10);
    }

    // ---------- SHOT CHOREOGRAPHY ----------
    let camShake = 0;

    if (t < 2.2) {
      // S0: Title fade-in over distant snowy forge
      const k = range(t, 0, 2.2);
      ov.black = 1 - smooth(0.0, 1.2, t);
      ov.title = smooth(0.15, 0.7, t) * (1 - smooth(1.65, 2.2, t));
      ov.bars = 1;
      Object.assign(tP, strikeArm(t, S1_HITS));
      setCam(-24, 16, 40, -1, 2, -2, 38);
    } else if (t < 14.0) {
      // S1: Wide establishing crane down from mountain village to glowing forge
      const k = easeInOut(range(t, 2.2, 14.0));
      ov.title = 1 - smooth(2.2, 2.7, t);
      Object.assign(tP, strikeArm(t, S1_HITS));
      setCam(lerp(-24, 5.2, k), lerp(15.5, 3.2, k), lerp(39, 9.8, k), lerp(-1.5, -0.3, k), lerp(2.2, 1.25, k), lerp(-2, -0.4, k), lerp(38, 40, k));
    } else if (t < 23.6) {
      // S2: Forge interior rhythm -> macro anvil -> wide lonely forge
      Object.assign(tP, strikeArm(t, S2_HITS));
      if (t < 17.5) {
        const k = range(t, 14.0, 17.5);
        setCam(lerp(2.1, 1.55, k), lerp(1.75, 1.62, k), lerp(2.2, 1.95, k), -0.3, 1.2, -0.35, 36);
      } else if (t < 19.6) {
        const k = range(t, 17.5, 19.6);
        setCam(lerp(0.85, 0.55, k), lerp(1.38, 1.24, k), lerp(1.15, 0.95, k), -0.18, 1.0, 0.16, 30);
      } else {
        const k = easeOut(range(t, 19.6, 23.6));
        tP.rSh = lerp(-0.75, -0.22, k); tP.rEl = lerp(-0.55, -0.25, k); tP.lean = lerp(0.12, 0.02, k); tP.headYaw = Math.sin(k * 2.5) * 0.18;
        setCam(lerp(2.6, 7.5, k), lerp(2.0, 3.6, k), lerp(4.2, 13.5, k), -0.5, 1.4, -0.6, 42);
      }
    } else if (t < 33.8) {
      // S3: Blizzard rises, Tomas looks up, dragon falls & crashes at 32.0!
      const stepOut = smooth(25.2, 27.6, t);
      tP.pos = [lerp(0.15, 0.2, stepOut), 0, lerp(-0.68, 1.55, stepOut)];
      tP.tongs = false;
      tP.rSh = -0.3; tP.rEl = -0.35; tP.lSh = -0.25; tP.lEl = -0.4;
      tP.lookUp = smooth(26.0, 28.4, t) * 0.55;
      tP.step = Math.sin(stepOut * Math.PI * 3) * 0.35 * (stepOut < 0.99 ? 1 : 0);

      if (t >= 28.8) {
        dVis = true;
        const fk = easeIn(range(t, 28.8, 32.0));
        const crashSettle = smooth(32.0, 33.4, t);
        dP.pos = [lerp(-26, 1.6, fk), lerp(34, 0.0, fk), lerp(26, 9.2, fk)];
        dP.yaw = lerp(1.4, 3.02, fk);
        dP.pitch = lerp(0.55, 0.05, fk) * (1 - crashSettle);
        dP.roll = lerp(-0.85, 0.18, fk) * (1 - crashSettle * 0.6);
        dP.bodyY = lerp(1.8, 0.85, fk);
        const flail = Math.sin(t * 14) * (1 - crashSettle);
        dP.wingL = wingPose(0.5 + flail * 0.5, -0.2, 0.25, 0.8, 0.35);
        dP.wingR = wingPose(0.4 - flail * 0.6, 0.1, 0.15, 0.95);
        dP.tuck = 1 - crashSettle;
        dP.eye = 0.05;
      }
      if (t >= 32.0) {
        fx.snowBlast(t, 32.0, new THREE.Vector3(1.6, 0, 9.2), 14, 520, 12, 3.6, 2.8);
        camShake = hit(t, 32.0, 0.03, 0.65) * 0.65;
        ov.gust = range(t, 32.4, 33.8);
      }
      if (t < 28.8) {
        const k = range(t, 23.6, 28.8);
        setCam(lerp(5.2, 2.4, k), lerp(2.5, 1.75, k), lerp(8.5, 5.2, k), lerp(0.1, 0.2, k), lerp(1.5, 1.9, k), lerp(0.2, 1.2, k), 40);
      } else {
        const fk = easeIn(range(t, 28.8, 32.0));
        setCam(lerp(4.0, 8.8, fk), lerp(1.6, 3.4, fk), lerp(4.2, 16.5, fk), lerp(-14, 1.5, fk), lerp(18, 1.2, fk), lerp(18, 8.8, fk), 44);
      }
    } else if (t < 45.7) {
      // S4: Silence beat -> dragon eye opens -> reveal torn left wing with royal arrows
      dVis = true;
      tP.pos = [0.2, 0, 1.6]; tP.tongs = false; tP.rSh = -0.35; tP.rEl = -0.35;
      const eyeOpen = smooth(35.3, 36.2, t);
      const liftHead = smooth(36.2, 39.2, t);
      const flutter = Math.sin(t * 9) * (hit(t, 40.6, 0.05, 0.7) + hit(t, 43.2, 0.05, 0.7)) * 0.14;
      dP.pos = [1.6, 0, 9.2]; dP.yaw = 3.02; dP.bodyY = lerp(0.9, 1.25, liftHead);
      dP.neckLift = lerp(-0.22, 0.35, liftHead); dP.neckYaw = lerp(0.3, 0.05, liftHead);
      dP.headPitch = lerp(0.25, 0.0, liftHead); dP.jaw = 0.06 + hit(t, 36.8, 0.15, 0.7) * 0.22;
      dP.eye = eyeOpen;
      dP.wingL = wingPose(0.08 + flutter, -0.18, 0.04, 0.96, 0.28);
      dP.wingR = wingPose(0.25, 0.4, 0.82, 0.45);
      if (t < 35.5) fx.snowBlast(t, 32.0, new THREE.Vector3(1.6, 0, 9.2), 14, 300, 12, 3.2, 3.2);
      if (t < 39.8) {
        camMode = "s4_face";
      } else {
        // Dramatic high-3/4 reveal of torn left wing + embedded arrows in snow
        const k = easeInOut(range(t, 39.8, 45.7));
        fxLight.position.set(-4.0, 5.5, 9.0); fxLight.color.setHex(0x9fc2f0); fxLight.intensity = 28;
        setCam(lerp(-9.5, -11.5, k), lerp(5.4, 6.5, k), lerp(4.8, 11.8, k), lerp(-1.2, -2.0, k), lerp(1.3, 1.1, k), lerp(7.8, 8.6, k), 42);
      }
    } else if (t < 55.6) {
      // S5: Tomas raises hammer to fight -> Dragon bows humbly in snow
      dVis = true;
      const raiseK = smooth(45.9, 46.8, t) * (1 - smooth(53.4, 55.2, t));
      tP.pos = [0.2, 0, 1.8]; tP.yaw = 0.15; tP.tongs = false;
      tP.rSh = lerp(-0.35, -2.55, raiseK); tP.rEl = lerp(-0.35, -1.25, raiseK); tP.lSh = lerp(-0.3, -1.1, raiseK); tP.lean = lerp(0.05, -0.12, raiseK);
      const bowK = smooth(50.6, 53.6, t);
      dP.pos = [1.6, 0, 9.2]; dP.yaw = 3.02; dP.bodyY = lerp(1.35, 1.05, bowK);
      dP.neckLift = lerp(0.55, -0.35, bowK); dP.neckCurl = lerp(0.1, 0.35, bowK); dP.headPitch = lerp(-0.08, 0.28, bowK);
      dP.jaw = 0.05 + hit(t, 49.0, 0.1, 0.6) * 0.2;
      dP.wingL = wingPose(0.08, -0.12, 0.12, 0.85, 0.32); dP.wingR = wingPose(0.28, 0.4, 0.8, 0.45);
      if (t < 50.6) {
        const k = range(t, 45.7, 50.6);
        setCam(lerp(2.4, 1.8, k), lerp(1.7, 1.45, k), lerp(5.0, 4.3, k), 0.15, 1.45, 1.5, 36);
      } else {
        const k = easeInOut(range(t, 50.6, 55.6));
        setCam(lerp(-3.8, -4.6, k), lerp(2.3, 1.7, k), lerp(2.4, 2.9, k), lerp(1.6, 1.5, k), lerp(1.9, 0.95, k), lerp(5.4, 4.8, k), 42);
      }
    } else if (t < 64.5) {
      // S6: Intimate 75mm close-up whisper: "Buatkan aku sayap, pandai besi. Sebelum mereka datang."
      dVis = true;
      const stepK = smooth(61.5, 64.0, t);
      tP.pos = [lerp(0.2, 0.6, stepK), 0, lerp(1.8, 3.1, stepK)]; tP.yaw = 0.15; tP.tongs = false;
      tP.rSh = -0.2; tP.rEl = -0.3; tP.lSh = lerp(-0.3, -1.0, stepK);
      const talk = (smooth(57.3, 57.6, t) * (1 - smooth(60.1, 60.4, t)) + smooth(60.9, 61.1, t) * (1 - smooth(62.7, 63.0, t)));
      dP.pos = [1.6, 0, 9.2]; dP.yaw = 3.02; dP.bodyY = 1.05;
      dP.neckLift = -0.25; dP.neckCurl = 0.25; dP.headPitch = 0.12;
      dP.jaw = 0.04 + talk * (0.14 + 0.08 * Math.sin(t * 10));
      dP.wingL = wingPose(0.06, -0.1, 0.12, 0.85, 0.35); dP.wingR = wingPose(0.25, 0.4, 0.8, 0.45);
      camMode = "s6_whisper";
    } else if (t < 77.5) {
      // S7: All winter long -> Dragon breathes fire into hearth -> Tomas forges steel!
      dVis = true;
      dP.pos = [-5.8, 0, 5.6]; dP.yaw = 2.72; dP.bodyY = 1.35;
      dP.neckLift = lerp(0.18, 0.04, fireBoost); dP.neckYaw = -0.06; dP.headPitch = lerp(0.05, 0.18, fireBoost);
      dP.jaw = 0.05 + fireBoost * 0.45;
      dP.wingL = wingPose(0.18, 0.25, 0.65, 0.55, 0.2); dP.wingR = wingPose(0.32, 0.45, 0.8, 0.45);
      dP.ironWing = t > 74.0; dP.plates = t > 74.0 ? 8 : 0;

      Object.assign(tP, strikeArm(t, S7_HITS));
      if (t < 73.5) { tP.rSh = -0.5; tP.rEl = -0.7; tP.headYaw = 0.55; } // watching dragon light coals
      if (t >= 71.3 && t <= 74.5) {
        fxLight.position.set(-2.3, 1.6, -1.4); fxLight.color.setHex(0xffaa44); fxLight.intensity = 82 * flk * fireBoost;
      }
      ov.flash = hit(t, 77.3, 0.04, 0.14) * 0.9;
      if (t < 70.5) {
        const k = easeInOut(range(t, 64.5, 70.5));
        setCam(lerp(-14, -7.5, k), lerp(7.5, 3.6, k), lerp(18.5, 11.5, k), lerp(-1.5, -1.2, k), lerp(1.8, 1.4, k), lerp(1.0, 0.5, k), 42);
      } else {
        const k = easeInOut(range(t, 70.5, 77.5));
        setCam(lerp(4.6, 2.4, k), lerp(2.0, 1.7, k), lerp(3.8, 2.7, k), lerp(-2.2, -0.5, k), lerp(1.35, 1.2, k), lerp(-0.8, -0.1, k), 40);
      }
    } else if (t < 89.6) {
      // S8: 100 thin steel plates, 1000 rivets — wing takes shape plate by plate!
      dVis = true;
      dP.pos = [2.2, 0, 8.2]; dP.yaw = 2.65; dP.bodyY = 1.25;
      dP.neckLift = 0.25; dP.neckYaw = -0.35; dP.headPitch = 0.15; dP.jaw = 0.04;
      dP.wingL = wingPose(0.06, -0.12, 0.0, 0.98, 0.08);
      dP.wingR = wingPose(0.32, 0.45, 0.82, 0.45);
      dP.ironWing = true;
      dP.plates = Math.floor(lerp(8, 99, smooth(77.5, 89.0, t)));
      dP.hotPlates = true;

      // Tomas moves along the stretched wing hammering rivets
      const wk = range(t, 77.5, 89.6);
      tP.pos = [lerp(-1.4, -3.8, wk), 0, lerp(5.4, 6.2, wk)];
      tP.yaw = 0.35; tP.crouch = 0.35; tP.tongs = false;
      Object.assign(tP, strikeArm(t, S8_RIVETS, 0.35));

      if (t < 83.2) {
        const k = easeInOut(range(t, 77.5, 83.2));
        setCam(lerp(-7.5, -5.8, k), lerp(6.6, 5.2, k), lerp(2.2, 3.2, k), lerp(-1.8, -2.5, k), 1.1, lerp(6.8, 7.3, k), 42);
      } else {
        const k = easeInOut(range(t, 83.2, 89.6));
        setCam(lerp(-6.5, -2.2, k), lerp(2.1, 2.6, k), lerp(9.8, 3.6, k), lerp(-1.8, -1.0, k), lerp(1.3, 1.5, k), lerp(6.6, 7.2, k), 34);
      }
    } else if (t < 96.0) {
      // S9: Dragon snaps alert -> War horn in valley, torches appear below!
      dVis = true;
      const alertK = smooth(89.9, 90.7, t);
      dP.pos = [2.2, 0, 8.2]; dP.yaw = lerp(2.65, 1.9, alertK); dP.bodyY = lerp(1.25, 1.65, alertK);
      dP.neckLift = lerp(0.25, 0.72, alertK); dP.neckYaw = lerp(-0.3, -0.55, alertK); dP.headPitch = -0.1; dP.jaw = 0.1;
      dP.wingL = wingPose(0.14, -0.05, 0.15, 0.9, 0.05); dP.wingR = wingPose(0.32, 0.4, 0.72, 0.5);
      dP.ironWing = true; dP.plates = 99;
      tP.pos = [-3.2, 0, 5.8]; tP.yaw = lerp(0.35, 0.1, alertK); tP.tongs = false; tP.rSh = -0.9; tP.rEl = -0.7; tP.headYaw = -0.35 * alertK;

      if (t < 92.2) {
        fxLight.position.set(-2.0, 4.5, 5.0); fxLight.color.setHex(0xffa050); fxLight.intensity = 22;
        const k = range(t, 89.6, 92.2);
        setCam(lerp(-7.5, -8.2, k), lerp(3.2, 3.8, k), lerp(1.8, 1.2, k), lerp(0.2, 1.2, k), lerp(1.8, 2.6, k), lerp(6.8, 7.2, k), 40);
      } else {
        const k = easeInOut(range(t, 92.2, 96.0));
        setCam(lerp(5, 12, k), lerp(9.5, 12.0, k), lerp(16, 20, k), 32, -24, 92, 42);
      }
    } else if (t < 104.8) {
      // S10: Knights climbing with blazing torches
      dVis = false; tVis = false;
      knightState(t, 2, kSt);
      torchLight.position.copy(kSt.pos).add(new THREE.Vector3(0, 4.5, 1)); torchLight.intensity = 55 * flk;
      if (t < 100.8) {
        const k = range(t, 96.0, 100.8);
        setCam(kSt.pos.x - lerp(8.5, 6.5, k), kSt.pos.y + lerp(2.6, 3.4, k), kSt.pos.z + lerp(6.0, 7.2, k), kSt.pos.x + 1.5, kSt.pos.y + 2.3, kSt.pos.z - 2.5, 36);
      } else {
        const k = easeInOut(range(t, 100.8, 104.8));
        knightState(t, 4, kSt);
        setCam(kSt.pos.x - 16, kSt.pos.y + lerp(16, 12, k), kSt.pos.z + 18, kSt.pos.x + 2, kSt.pos.y + 1, kSt.pos.z - 6, 40);
      }
    } else if (t < 110.5) {
      // S11: Final rivet strike (106.4) + spark flash -> Tomas steps back "Terbanglah!"
      dVis = true;
      dP.pos = [1.5, 0, 10.5]; dP.yaw = 0.12; dP.bodyY = 1.45;
      dP.neckLift = 0.45; dP.neckYaw = 0.15; dP.headPitch = -0.05;
      dP.wingL = wingPose(0.15, -0.05, 0.25, 0.9, 0.05); dP.wingR = wingPose(0.25, 0.35, 0.72, 0.5);
      dP.ironWing = true; dP.plates = t >= 106.4 ? 100 : 99; dP.hotPlates = t < 107.4;

      if (t < 107.6) {
        tP.pos = [3.4, 0, 12.1]; tP.yaw = Math.PI - 0.15; tP.tongs = false;
        Object.assign(tP, strikeArm(t, S11_FINAL, 0.55));
        const rivetPt = new THREE.Vector3(3.1, 1.85, 11.2);
        fxLight.position.set(3.8, 2.8, 12.4); fxLight.color.setHex(0xffb860); fxLight.intensity = 34 + hit(t, 106.4, 0.02, 0.6) * 55;
        if (t >= 106.4) fx.sparks(t, 106.4, rivetPt, 95, 1.45, 77, 1.1);
        ov.flash = hit(t, 106.45, 0.03, 0.18) * 0.95;
        const k = range(t, 104.8, 107.6);
        setCam(lerp(6.8, 6.1, k), lerp(2.6, 2.35, k), lerp(15.2, 14.4, k), 2.8, 1.75, 10.9, 34);
      } else {
        const k = easeOut(range(t, 107.6, 110.5));
        tP.pos = [lerp(1.2, -1.8, k), 0, lerp(6.8, 4.6, k)]; tP.yaw = 0.32; tP.tongs = false;
        tP.rSh = lerp(-0.6, -2.5, smooth(108.0, 108.9, t)); tP.rEl = lerp(-0.5, -0.25, smooth(108.0, 108.9, t));
        tP.lookUp = 0.35;
        setCam(lerp(-0.2, -0.7, k), 1.65, lerp(8.2, 7.6, k), -1.6, 1.55, 4.6, 34);
      }
    } else if (t < 125.0) {
      // S12: Held breath -> Unfold 20m iron wings -> FLAP 1 (116.4) -> FLAP 2 (118.0) -> Launch!
      dVis = true;
      const unfold = smooth(112.2, 115.2, t);
      const liftOff = easeIn(range(t, 121.0, 125.0));

      // Flap cycle curve anchored to exact flap timestamps!
      let flapY = 0, flapSweep = 0;
      const addFlap = (tf, amp = 1.0) => {
        const dt = t - tf;
        if (dt < -0.75 || dt > 0.95) return;
        if (dt < 0) { const u = smooth(-0.75, 0.0, dt); flapY += u * 0.72 * amp; flapSweep -= u * 0.12; }
        else { const u = smooth(0.0, 0.35, dt); const ret = smooth(0.35, 0.95, dt); flapY += (lerp(0.72, -0.52, u) * (1 - ret)) * amp; flapSweep += Math.sin(u * Math.PI) * 0.25; }
      };
      addFlap(116.4, 0.95); addFlap(118.0, 1.1); addFlap(121.0, 1.15); addFlap(123.6, 1.05);

      const hoverBob = hit(t, 118.0, 0.1, 1.2) * 0.9 + hit(t, 121.0, 0.1, 1.5) * 1.4;
      const p0 = flightCurve.getPointAt(clamp(liftOff * 0.16, 0, 1));
      dP.pos = [lerp(1.5, p0.x, liftOff), lerp(0, p0.y, liftOff) + hoverBob * (1 - liftOff * 0.5), lerp(10.5, p0.z, liftOff)];
      dP.yaw = lerp(0.12, 0.32, liftOff);
      dP.pitch = lerp(0, -0.22, liftOff) - flapY * 0.08;
      dP.bodyY = lerp(1.5, 2.25, unfold);
      dP.neckLift = lerp(0.45, 0.75, unfold) - liftOff * 0.35;
      dP.headPitch = -0.15; dP.jaw = 0.08 + hit(t, 118.0, 0.08, 0.8) * 0.25;
      dP.tuck = smooth(121.2, 123.5, t);
      dP.wingL = wingPose(lerp(0.15, 0.22, unfold) + flapY, flapSweep, lerp(0.65, 0.0, unfold), lerp(0.5, 1.0, unfold));
      dP.wingR = wingPose(lerp(0.25, 0.22, unfold) + flapY, flapSweep, lerp(0.72, 0.0, unfold), lerp(0.5, 1.0, unfold));
      dP.ironWing = true; dP.plates = 100;

      // Tomas bracing in snow wind
      const brace = hit(t, 116.4, 0.08, 1.2) + hit(t, 118.0, 0.08, 1.5);
      tP.pos = [-2.6, 0, 4.4]; tP.yaw = 0.35; tP.tongs = false;
      tP.lean = -0.25 * clamp(brace, 0, 1); tP.crouch = 0.25 * clamp(brace, 0, 1);
      tP.lSh = -1.6 * clamp(brace, 0, 1) - 0.3; tP.rSh = -0.6; tP.lookUp = 0.4 + liftOff * 0.45;

      fx.snowBlast(t, 116.45, new THREE.Vector3(1.5, 0, 10.5), 16, 420, 41, 2.6, 2.4);
      fx.snowBlast(t, 118.05, new THREE.Vector3(1.5, 0, 10.5), 22, 620, 53, 4.0, 3.0);
      camShake = (hit(t, 116.4, 0.04, 0.5) * 0.25 + hit(t, 118.0, 0.04, 0.7) * 0.42);
      fxLight.position.set(5.0, 6.2, 7.5); fxLight.color.setHex(0xb8d4f8); fxLight.intensity = 34;

      const k = easeInOut(range(t, 110.5, 125.0));
      setCam(lerp(-10.5, -5.8, k), lerp(4.2, 5.4, k), lerp(2.6, 3.8, k), dP.pos[0] + 1.2, dP.pos[1] + 2.4, dP.pos[2], lerp(44, 48, k));
    } else if (t < 136.5) {
      // S13: SIGNATURE CONTINUOUS CHASE SHOT — arrows deflect -> over torches -> cloud whiteout -> SUNRISE!
      dVis = true; tVis = false;
      const u = clamp(lerp(0.16, 0.98, easeInOut(range(t, 125.0, 136.5))), 0, 0.999);
      const pos = flightCurve.getPointAt(u);
      const tan = flightCurve.getTangentAt(u);
      const flap = Math.sin((t - 125.4) * 3.7);
      const bank = Math.sin(u * Math.PI * 2.1) * 0.28;
      dP.pos = [pos.x, pos.y + flap * 0.45, pos.z];
      dP.yaw = Math.atan2(tan.x, tan.z);
      dP.pitch = -Math.asin(clamp(tan.y, -0.8, 0.8));
      dP.roll = bank;
      dP.bodyY = 0; dP.tuck = 1; dP.neckLift = 0.05; dP.headPitch = -0.05; dP.tailAmp = 0.14; dP.tailRate = 2.6;
      dP.wingL = wingPose(flap * 0.62 + 0.1, -Math.cos((t - 125.4) * 3.7) * 0.18, 0.0, 1.0);
      dP.wingR = wingPose(flap * 0.62 + 0.1, -Math.cos((t - 125.4) * 3.7) * 0.18, 0.0, 1.0);
      dP.ironWing = true; dP.plates = 100;

      // Volley of arrows from knights deflecting off the iron wing plates with sparks!
      for (let i = 0; i < fx.NA; i++) {
        const ad = arrowDefs[i];
        const dt = t - ad.tHit;
        if (dt < -0.65 || dt > 0.7) continue;
        knightState(t, ad.kn, kSt);
        vA.copy(kSt.pos).add(new THREE.Vector3(0, 2.8, 0));
        vB.set(dP.pos[0] + 2.6 + ad.dx * 0.35, dP.pos[1] + 0.8 + ad.dy * 0.35, dP.pos[2] + ad.dz * 0.35);
        if (dt < 0) {
          fx.setArrow(i, vA, vB, 1 + dt / 0.65, true);
        } else {
          // Ricochet tumbling away!
          vC.copy(vB).add(new THREE.Vector3(ad.rx * dt, ad.ry * dt - 4.9 * dt * dt, ad.rz * dt));
          vD.set(ad.rx, ad.ry - 9.8 * dt, ad.rz);
          fx.setArrowRaw(i, vC, vD);
          if (i < 8) fx.sparks(t, ad.tHit, vB, 34, 1.2, 200 + i, 0.6);
        }
      }
      fx.commitArrows();

      ov.white = inClouds * 0.92;
      // Camera on dragon's LEFT (IRON-WING) side so the 100 steel plates shine & catch arrow sparks + sunrise!
      const k = range(t, 125.0, 136.5);
      const orbitA = lerp(2.25, 0.92, smooth(0.42, 0.92, k));
      const dist = lerp(14.5, 16.5, smooth(0.65, 1.0, k));
      const hOff = lerp(2.8, 2.2, k) - smooth(0.2, 0.5, k) * 1.6 + smooth(0.62, 1.0, k) * 3.8;
      if (dawnSky > 0.2) { fxLight.position.set(pos.x + 12, pos.y + 8, pos.z + 14); fxLight.color.setHex(0xffd28a); fxLight.intensity = 60 * dawnSky; }
      setCam(pos.x + Math.sin(orbitA) * dist, pos.y + hOff, pos.z + Math.cos(orbitA) * dist, pos.x + 1.5 + tan.x * 4, pos.y + tan.y * 2 + 0.6, pos.z + tan.z * 4, lerp(46, 40, smooth(0.7, 1.0, k)));
      if (dawnSky > 0.3) ov.glows.push({ p: pos.clone().add(new THREE.Vector3(60, 24, 300)), c: [255, 205, 125], r: 320, a: dawnSky * 0.55, screen: true });
    } else {
      // S14: Knights watch dragon soar into sunrise -> Morning forge, Tomas hammers again -> End title
      kTorchOn = 0.25; kLookUp = 1.0;
      dVis = t < 141.0;
      const du = range(t, 136.5, 141.0);
      dP.pos = [lerp(18, 44, du), lerp(24, 38, du), lerp(88, 155, du)];
      dP.yaw = 0.35; dP.pitch = -0.15; dP.tuck = 1; dP.ironWing = true; dP.plates = 100;
      const fl = Math.sin(t * 3.2);
      dP.wingL = wingPose(fl * 0.45 + 0.1, 0, 0, 1); dP.wingR = wingPose(fl * 0.45 + 0.1, 0, 0, 1);

      Object.assign(tP, strikeArm(t, S14_HITS));
      tP.pos = [0.15, 0, -0.68]; tP.yaw = 0; tP.tongs = true;

      if (t < 140.8) {
        tVis = false;
        const k = easeInOut(range(t, 136.5, 140.8));
        setCam(lerp(-3.5, 1.5, k), lerp(2.2, 2.5, k), lerp(11.5, 12.2, k), lerp(6, 14, k), lerp(7.5, 12.5, k), lerp(45, 70, k), 42);
      } else if (t < 147.2) {
        kVis = false;
        const k = easeInOut(range(t, 140.8, 147.2));
        setCam(lerp(2.4, 5.2, k), lerp(1.7, 2.7, k), lerp(2.6, 7.2, k), -0.2, 1.25, -0.2, 38);
      } else {
        kVis = false;
        const k = easeInOut(range(t, 147.2, DUR));
        setCam(lerp(5.2, 14.0, k), lerp(2.7, 9.5, k), lerp(7.2, 24.0, k), 0, 2.2, 0, 40);
        ov.title = smooth(147.6, 148.8, t) * (1 - smooth(150.8, 151.9, t));
        ov.titleY = 260;
        ov.black = smooth(150.6, DUR, t);
      }
      ov.glows.push({ p: new THREE.Vector3(60, 48, 300), c: [255, 200, 120], r: 280, a: 0.45, screen: true });
    }

    // ---------- update entities ----------
    dragon.root.visible = dVis;
    if (dVis) {
      dragon.update(dP, t);
      if (camMode === "s4_face") {
        const k = easeInOut(range(t, 33.8, 39.8));
        const h = dragon.headWorld;
        setCam(h.x + lerp(-2.8, -2.2, k), h.y + lerp(0.55, 0.75, k), h.z + lerp(-3.1, -2.7, k), h.x + 0.25, h.y + 0.05, h.z + 0.35, 34);
      } else if (camMode === "s6_whisper") {
        const k = easeInOut(range(t, 55.6, 64.5));
        const h = dragon.headWorld;
        fxLight.position.set(h.x - 1.8, h.y + 1.2, h.z - 2.2); fxLight.color.setHex(0xffa855); fxLight.intensity = 16;
        setCam(h.x + lerp(-2.4, -2.0, k), h.y + lerp(0.45, 0.32, k), h.z + lerp(-2.9, -2.5, k), h.x + 0.2, h.y - 0.02, h.z + 0.45, 30);
      }
      // Dragon nostril steam & fire breath particles using world head transforms
      if (t >= 35.8 && t <= 42.0) { fx.steam(t, 35.8, dragon.nostrilWorld, dragon.headForward, 1); fx.steam(t, 38.6, dragon.nostrilWorld, dragon.headForward, 2); }
      if (t >= 52.8 && t <= 63.5) { fx.steam(t, 52.8, dragon.nostrilWorld, dragon.headForward, 3); fx.steam(t, 57.5, dragon.nostrilWorld, dragon.headForward, 4); fx.steam(t, 60.5, dragon.nostrilWorld, dragon.headForward, 5); }
      if (t >= 71.3 && t <= 74.6) {
        vA.copy(hearthPt).sub(dragon.mouthWorld).normalize();
        fx.fire(t, 71.3, 73.9, dragon.mouthWorld, vA, 11, 0.9);
      }
      // Rivet sparks during S8 right on active plate!
      for (let i = 0; i < S8_RIVETS.length; i++) {
        const te = S8_RIVETS[i];
        if (t >= te && t <= te + 0.8) {
          dragon.plateWorld(Math.min(99, Math.max(0, dP.plates - 1)), vA);
          fx.sparks(t, te, vA, 38, 0.85, 80 + i, 0.7);
        }
      }
      if (dP.eye > 0.3 && t > 34 && t < 66) ov.glows.push({ p: dragon.eyeWorld, c: [255, 200, 70], r: 22, a: dP.eye * 0.55 });
    }

    tomas.root.visible = tVis;
    if (tVis) tomas.update(tP, t);

    knights.group.visible = kVis;
    if (kVis) {
      knights.update(t, kLookUp, kTorchOn);
      for (let i = 0; i < NK; i += 2) {
        if (knights.torches[i].y > -500 && kTorchOn > 0.1) {
          ov.glows.push({ p: knights.torches[i], c: [255, 145, 50], r: 58 * kTorchOn, a: 0.55 * flk * kTorchOn });
        }
      }
    }

    // key shadow tracks active focal center
    key.position.set(camT.x + lerp(-18, 22, dawnSky), camT.y + lerp(28, 16, dawnSky), camT.z + lerp(-22, 48, dawnSky));
    key.target.position.copy(camT);
    key.target.updateMatrixWorld();

    // camera shake
    if (camShake > 0.001) {
      camP.x += noise1(t * 43) * camShake;
      camP.y += noise1(t * 51 + 7) * camShake * 0.7;
    }
    camera.position.copy(camP);
    camera.lookAt(camT);
    snowU.uCam.value.copy(camP);

    fx.end();
    world.renderer.render(scene, camera);
    overlay.draw(t, camera, ov);
  };
}
