#!/usr/bin/env node
/**
 * Search and download genuine CC0 / Public Domain real-world sound effects
 * via Openverse (Freesound CC0 index) with Wikimedia Commons CC0/PD fallback.
 * Zero API keys, zero login, zero npm dependencies. Converts output to 48 kHz stereo WAV via ffmpeg.
 *
 * Usage:
 *   node sfx.mjs search "<short english query>" [--max-dur 20] [--min-dur 0.1] [--limit 6]
 *   node sfx.mjs get "<short english query>" --out assets/sfx/birds.wav [--pick 0] [--max-dur 20] [--trim start:dur]
 *   node sfx.mjs get --url "<direct audio url>" --out assets/sfx/birds.wav [--trim start:dur]
 */

import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";

const UA = "cinecode-sfx/1.0 (+https://openverse.org)";
const CACHE_DIR = path.resolve(".sfx-cache");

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

function cacheKey(str) {
  return crypto.createHash("sha256").update(str).digest("hex").slice(0, 16);
}

async function fetchJsonCached(url) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const file = path.join(CACHE_DIR, `q_${cacheKey(url)}.json`);
  if (fs.existsSync(file)) {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  }
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (res.status === 429) {
    return { _rateLimited: true };
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
  }
  const data = await res.json();
  fs.writeFileSync(file, JSON.stringify(data));
  return data;
}

async function searchOpenverse(query, { minDur = 0.05, maxDur = 60, limit = 8 } = {}) {
  const params = new URLSearchParams({
    q: query,
    source: "freesound",
    license: "cc0",
    page_size: "20",
  });
  const url = `https://api.openverse.org/v1/audio/?${params.toString()}`;
  const data = await fetchJsonCached(url);
  if (data._rateLimited) return { items: [], rateLimited: true };

  const items = (data.results || [])
    .map((r) => ({
      title: String(r.title || "untitled").replace(/\s+/g, " ").trim(),
      dur: Number(r.duration || 0) / 1000,
      license: String(r.license || "cc0").toLowerCase(),
      source: r.source || "freesound",
      url: r.url,
      tags: (r.tags || []).slice(0, 5).map((t) => t.name).join(", "),
    }))
    .filter((r) => r.url && r.license === "cc0" && r.dur >= minDur && r.dur <= maxDur);

  return { items: items.slice(0, limit), rateLimited: false };
}

async function searchWikimediaCC0(query, { minDur = 0.05, maxDur = 60, limit = 8 } = {}) {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: `filetype:audio ${query}`,
    gsrnamespace: "6",
    gsrlimit: "15",
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    format: "json",
  });
  const url = `https://commons.wikimedia.org/w/api.php?${params.toString()}`;
  const data = await fetchJsonCached(url);
  if (data._rateLimited) return [];

  const pages = Object.values(data.query?.pages || {});
  const items = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info?.url) continue;
    const mime = String(info.mime || "").toLowerCase();
    const title = String(p.title || "").replace(/^File:/, "");
    if (mime.includes("midi") || /\.midi?$/i.test(title)) continue;
    const lic = String(info.extmetadata?.LicenseShortName?.value || "").toLowerCase();
    const isCC0 = /\bcc0\b|public domain|\bpd\b/.test(lic);
    if (!isCC0) continue;
    const dur = Number(info.duration || 0);
    if (dur > 0 && (dur < minDur || dur > maxDur)) continue;
    items.push({
      title,
      dur,
      license: lic.includes("cc0") ? "cc0" : "pd",
      source: "wikimedia",
      url: info.url,
      tags: info.mime || "",
    });
  }
  return items.slice(0, limit);
}

async function searchAll(query, opts) {
  let res = { items: [], rateLimited: false };
  try {
    res = await searchOpenverse(query, opts);
  } catch (err) {
    console.error(`[sfx] Openverse warning: ${err.message}`);
  }
  if (res.items.length) return res.items;
  if (res.rateLimited) {
    console.error("[sfx] Openverse rate-limited, trying Wikimedia Commons CC0/PD...");
  }
  try {
    return await searchWikimediaCC0(query, opts);
  } catch (err) {
    console.error(`[sfx] Wikimedia warning: ${err.message}`);
    return [];
  }
}

async function downloadToWav(url, outPath, trim) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const ext = path.extname(new URL(url).pathname).toLowerCase() || ".bin";
  const cachedRaw = path.join(CACHE_DIR, `raw_${cacheKey(url)}${ext}`);

  if (!fs.existsSync(cachedRaw)) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}): ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 256) throw new Error(`Downloaded file too small (${buf.length} bytes): ${url}`);
    fs.writeFileSync(cachedRaw, buf);
  }

  const ffArgs = ["-y", "-loglevel", "error", "-i", cachedRaw];
  if (trim) {
    const parts = String(trim).split(":").map(Number);
    if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n) || n < 0) || parts[1] <= 0) {
      throw new Error(`Invalid --trim "${trim}" (expected start:duration in seconds, e.g. 0.5:4)`);
    }
    ffArgs.push("-ss", String(parts[0]), "-t", String(parts[1]));
  }
  ffArgs.push("-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", outPath);

  try {
    execFileSync("ffmpeg", ffArgs, { stdio: "inherit" });
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error("ffmpeg is required to convert downloaded CC0 audio to 48 kHz WAV.");
    }
    throw err;
  }
}

async function main() {
  const { flags, pos } = parseArgs(process.argv.slice(2));
  const cmd = pos[0];

  if (flags.help || !cmd || !["search", "get"].includes(cmd)) {
    console.log(
      "Usage:\n" +
        '  node sfx.mjs search "<short english query>" [--max-dur 20] [--min-dur 0.1] [--limit 6]\n' +
        '  node sfx.mjs get "<short english query>" --out assets/sfx/name.wav [--pick 0] [--max-dur 20] [--trim start:dur]\n' +
        '  node sfx.mjs get --url "<direct url>" --out assets/sfx/name.wav [--trim start:dur]'
    );
    process.exit(flags.help ? 0 : 2);
  }

  const minDur = Number(flags["min-dur"] ?? 0.05);
  const maxDur = Number(flags["max-dur"] ?? 60);
  const limit = Number(flags.limit ?? 6);

  if (cmd === "search") {
    const query = pos.slice(1).join(" ").trim();
    if (!query) throw new Error("Provide a short English search query.");
    const items = await searchAll(query, { minDur, maxDur, limit });
    if (!items.length) {
      console.log(`No CC0 audio found for "${query}". Try a shorter 1-2 word English query or synthesize with dsp.py.`);
      process.exit(1);
    }
    items.forEach((it, idx) => {
      const d = it.dur > 0 ? `${it.dur.toFixed(2)}s` : "?s";
      const tagStr = it.tags ? ` [${it.tags}]` : "";
      console.log(`[${idx}] (${it.license}/${it.source}, ${d}) ${it.title}${tagStr}\n    ${it.url}`);
    });
    return;
  }

  // cmd === "get"
  const outPath = flags.out ? path.resolve(flags.out) : null;
  if (!outPath) throw new Error("--out <path.wav> is required for `get`.");

  let targetUrl = flags.url || null;
  let pickedMeta = null;

  if (!targetUrl) {
    const query = pos.slice(1).join(" ").trim();
    if (!query) throw new Error("Provide a query or --url for `get`.");
    const items = await searchAll(query, { minDur, maxDur, limit: Math.max(limit, 10) });
    if (!items.length) {
      throw new Error(`No CC0 audio found for "${query}". Try a simpler English query or synthesize with dsp.py.`);
    }
    const idx = Math.max(0, Math.min(items.length - 1, Number(flags.pick ?? 0)));
    pickedMeta = items[idx];
    targetUrl = pickedMeta.url;
  }

  await downloadToWav(targetUrl, outPath, flags.trim);
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  const label = pickedMeta ? `${pickedMeta.title} (${pickedMeta.license}/${pickedMeta.source})` : targetUrl;
  console.log(`Saved ${path.relative(process.cwd(), outPath)} (${kb} KB) <- ${label}`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
