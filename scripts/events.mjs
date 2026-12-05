#!/usr/bin/env node
/**
 * Export window.DUR and window.EV (timeline sound-event cues) from an index.html film
 * to JSON so Python audio/mix.py can lock every foley hit to exact animation timestamps.
 *
 * Usage:
 *   node events.mjs <filmDir> [--out audio/events.json] [--size 1280x720] [--q key=val]
 */

import * as fs from "node:fs";
import * as path from "node:path";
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
    console.log("Usage: node events.mjs <filmDir> [--out audio/events.json] [--size 1280x720] [--q key=val]");
    process.exit(flags.help ? 0 : 2);
  }

  const filmDir = path.resolve(pos[0]);
  const outPath = path.resolve(flags.out || path.join(filmDir, "audio/events.json"));
  const { width, height } = parseSize(flags.size || "1280x720");

  const playwright = loadPlaywright(filmDir);
  const srv = await startServer(filmDir);
  const ctx = await openFilmPage(playwright, srv.url, {
    width,
    height,
    angle: flags.angle,
    query: flags.q || "",
    quiet: true,
  });

  try {
    const data = await ctx.page.evaluate(() => ({
      dur: Number(window.DUR || 0),
      ev: Array.isArray(window.EV) ? window.EV : [],
    }));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(data, null, 2) + "\n");
    console.log(`Exported ${data.ev.length} events (dur=${data.dur.toFixed(2)}s) -> ${path.relative(process.cwd(), outPath)}`);
  } finally {
    await ctx.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
