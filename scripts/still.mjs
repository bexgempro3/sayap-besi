#!/usr/bin/env node
/**
 * Render one or more still frames from an index.html film (window.READY + window.render(t))
 * inside a single Playwright page, with optional automatic FFmpeg Contact Sheet stitching.
 *
 * Usage:
 *   node still.mjs <filmDir> [t1 t2 ...]
 *     [--range start:end:step] [--count N]
 *     [--size 1280x720] [--scale 0.5] [--quality 90]
 *     [--out out/qa/frames] [--sheet out/qa/contact.jpg] [--cols 3]
 *     [--angle metal|gl|vulkan|swiftshader|default] [--q key=val]
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { loadPlaywright, openFilmPage, parseSize, startServer } from "./_page.mjs";

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      const isBool = !next || next.startsWith("--");
      flags[k] = isBool ? true : next;
      if (!isBool) i++;
    } else {
      pos.push(a);
    }
  }
  return { flags, pos };
}

async function main() {
  const { flags, pos } = parseArgs(process.argv.slice(2));
  if (flags.help || !pos.length) {
    console.log(
      "Usage: node still.mjs <filmDir> [t1 t2 ...] [--range a:b:step] [--count N] " +
        "[--size 1280x720] [--scale 0.5] [--quality 90] [--out dir] [--sheet out.jpg] [--cols N] [--angle backend]"
    );
    process.exit(flags.help ? 0 : 2);
  }

  const filmDir = path.resolve(pos[0]);
  const explicitTimes = pos.slice(1).map(Number);
  if (explicitTimes.some((n) => !Number.isFinite(n) || n < 0)) {
    throw new Error("Timestamps must be non-negative numbers in seconds.");
  }

  const { width, height } = parseSize(flags.size || "1280x720");
  const quality = Math.max(10, Math.min(100, Number(flags.quality || 90)));
  const sheetPath = flags.sheet ? path.resolve(flags.sheet) : null;
  const outDir = path.resolve(flags.out || path.join(filmDir, "out/qa/frames"));
  fs.mkdirSync(outDir, { recursive: true });

  const playwright = loadPlaywright(filmDir);
  const srv = await startServer(filmDir);
  const ctx = await openFilmPage(playwright, srv.url, {
    width,
    height,
    angle: flags.angle,
    query: flags.q || "",
  });

  try {
    const times = [...explicitTimes];

    if (flags.range) {
      const parts = String(flags.range).split(":").map(Number);
      if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n)) || parts[2] <= 0 || parts[1] < parts[0]) {
        throw new Error(`Invalid --range "${flags.range}" (use start:end:step, e.g. 12:13:0.25)`);
      }
      const [a, b, step] = parts;
      for (let t = a; t <= b + 1e-6; t += step) times.push(Number(t.toFixed(3)));
    }

    if (flags.count) {
      const n = Number(flags.count);
      if (!Number.isInteger(n) || n < 1) throw new Error("--count must be a positive integer");
      const dur = await ctx.page.evaluate(() => Number(window.DUR));
      if (!Number.isFinite(dur) || dur <= 0) {
        throw new Error("--count requires window.DUR > 0 to be set on the page");
      }
      if (n === 1) {
        times.push(Number((dur * 0.5).toFixed(3)));
      } else {
        const start = dur * 0.05;
        const span = dur * 0.87;
        for (let i = 0; i < n; i++) {
          times.push(Number((start + (span * i) / (n - 1)).toFixed(3)));
        }
      }
    }

    if (!times.length) {
      throw new Error("Provide timestamps (e.g. 0 5 10), --range a:b:step, or --count N.");
    }

    const prefix = `still_${Date.now()}_`;
    const rendered = [];

    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      const t0 = Date.now();
      await ctx.page.evaluate(async (sec) => {
        await window.render(sec);
      }, t);
      if (ctx.getFatal()) throw ctx.getFatal();

      const idx = String(i).padStart(3, "0");
      const file = sheetPath
        ? path.join(outDir, `${prefix}${idx}.jpg`)
        : path.join(outDir, `t_${t.toFixed(2).replace(".", "_")}s.jpg`);
      await ctx.page.screenshot({ path: file, type: "jpeg", quality });

      const lost = await ctx.glLost();
      if (lost) throw new Error(`WebGL context lost (${lost}) at t=${t}s. Try --angle swiftshader.`);

      rendered.push({ i, t, file });
      console.log(`#${i} t=${t.toFixed(2)}s -> ${path.relative(process.cwd(), file)} (${Date.now() - t0}ms)`);
    }

    if (sheetPath) {
      fs.mkdirSync(path.dirname(sheetPath), { recursive: true });
      const n = rendered.length;
      const cols = flags.cols ? Math.max(1, Number(flags.cols)) : n <= 4 ? 2 : 3;
      const rows = Math.ceil(n / cols);
      const scale = Number(flags.scale || 0.5);
      const tileW = Math.max(160, Math.round((width * scale) / 2) * 2);

      const pattern = path.join(outDir, `${prefix}%03d.jpg`);
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-loglevel",
          "error",
          "-start_number",
          "0",
          "-i",
          pattern,
          "-vf",
          `scale=${tileW}:-1,tile=${cols}x${rows}:margin=4:padding=4:color=0x111111`,
          "-q:v",
          "4",
          sheetPath,
        ],
        { stdio: "inherit" }
      );
      for (const r of rendered) {
        try {
          fs.unlinkSync(r.file);
        } catch {}
      }
      console.log(
        `Contact sheet (${cols}x${rows}, ${n} frames) -> ${path.relative(process.cwd(), sheetPath)}`
      );
    }
  } finally {
    await ctx.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
