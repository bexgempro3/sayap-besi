import * as THREE from "three";
import { clamp, smooth } from "./util.js";

export function parseVTT(txt) {
  const cues = [];
  const toS = (s) => { const [h, m, r] = s.trim().split(":"); return +h * 3600 + +m * 60 + parseFloat(r); };
  for (const block of txt.replace(/\r/g, "").split(/\n\n+/)) {
    const lines = block.split("\n").filter(Boolean);
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i].split("-->");
    cues.push({ s: toS(a), e: toS(b), text: lines.slice(i + 1).join(" ") });
  }
  return cues;
}

export function createOverlay(canvas) {
  const ctx = canvas.getContext("2d");
  const W = 1280, Hh = 720;
  const v = new THREE.Vector3();
  function project(p, cam) { v.copy(p).project(cam); return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * Hh, z: v.z, behind: v.z > 1 || v.z < -1 }; }
  function wrap(text, maxW) {
    const words = text.split(" "); const lines = []; let cur = "";
    for (const w of words) { const tt = cur ? cur + " " + w : w; if (ctx.measureText(tt).width > maxW && cur) { lines.push(cur); cur = w; } else cur = tt; }
    if (cur) lines.push(cur); return lines;
  }
  return {
    draw(t, cam, S) {
      ctx.clearRect(0, 0, W, Hh);
      // glows
      ctx.globalCompositeOperation = "lighter";
      for (const g of S.glows) {
        const p = project(g.p, cam); if (p.behind) continue;
        const dist = cam.position.distanceTo(g.p);
        const r = g.r * (g.screen ? 1 : 300 / Math.max(dist, 1));
        if (r < 1 || p.x < -r || p.x > W + r || p.y < -r || p.y > Hh + r) continue;
        const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        gr.addColorStop(0, `rgba(${g.c[0]},${g.c[1]},${g.c[2]},${g.a})`);
        gr.addColorStop(0.35, `rgba(${g.c[0]},${g.c[1]},${g.c[2]},${g.a * 0.35})`);
        gr.addColorStop(1, `rgba(${g.c[0]},${g.c[1]},${g.c[2]},0)`);
        ctx.fillStyle = gr; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = "source-over";
      // snow gust wipe: band of white streaks moving across
      if (S.gust > 0) {
        const k = S.gust; // 0..1 progress
        const cx = -400 + k * (W + 800);
        const gr = ctx.createLinearGradient(cx - 380, 0, cx + 380, 0);
        gr.addColorStop(0, "rgba(232,238,245,0)"); gr.addColorStop(0.5, "rgba(232,238,245,0.97)"); gr.addColorStop(1, "rgba(232,238,245,0)");
        ctx.fillStyle = gr; ctx.fillRect(0, 0, W, Hh);
        ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 2;
        for (let i = 0; i < 40; i++) { const y = (i * 97.3) % Hh, x = cx + ((i * 211) % 700) - 350; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 120, y + 8); ctx.stroke(); }
      }
      if (S.flash > 0) { ctx.fillStyle = `rgba(${S.flashC || "255,170,80"},${S.flash})`; ctx.fillRect(0, 0, W, Hh); }
      if (S.white > 0) { ctx.fillStyle = `rgba(240,244,250,${S.white})`; ctx.fillRect(0, 0, W, Hh); }
      if (S.black > 0) { ctx.fillStyle = `rgba(0,0,0,${S.black})`; ctx.fillRect(0, 0, W, Hh); }
      // letterbox
      if (S.bars > 0) { const h = 54 * S.bars; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, Hh - h, W, h); }
      // title
      if (S.title > 0) {
        ctx.save(); ctx.globalAlpha = S.title; ctx.textAlign = "center";
        ctx.shadowColor = "rgba(255,138,42,0.75)"; ctx.shadowBlur = 28;
        ctx.fillStyle = "#FDE7C4"; ctx.font = "700 72px 'Cinzel', 'Liberation Serif', 'DejaVu Serif', Georgia, serif";
        const sp = 0.22 * 76; const txt = "SAYAP BESI"; let wsum = 0; for (const ch of txt) wsum += ctx.measureText(ch).width + sp; wsum -= sp;
        let x = W / 2 - wsum / 2; const y = S.titleY || 300;
        ctx.textAlign = "left"; for (const ch of txt) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + sp; }
        ctx.shadowBlur = 10; ctx.font = "italic 22px 'Liberation Serif', 'DejaVu Serif', Georgia, serif"; ctx.fillStyle = "#F6B26B"; ctx.textAlign = "center";
        ctx.fillText(S.subtitleLine || "sebuah dongeng dari Pegunungan Kelabu", W / 2, y + 48);
        ctx.restore();
      }
      // subtitles
      if (S.sub) {
        ctx.save(); ctx.font = "italic 24px 'Liberation Serif', 'DejaVu Serif', Georgia, serif"; ctx.textAlign = "center"; ctx.fillStyle = "#F3EBDD";
        ctx.shadowColor = "rgba(0,0,0,0.95)"; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
        const lines = wrap(S.sub, 980);
        const base = Hh - (S.bars > 0.5 ? 20 : 54) - (lines.length - 1) * 32;
        ctx.globalAlpha = S.subA ?? 1;
        lines.forEach((l, i) => ctx.fillText(l, W / 2, base + i * 32));
        ctx.restore();
      }
    },
  };
}
