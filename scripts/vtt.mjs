#!/usr/bin/env node
/**
 * Groq Whisper STT audio-to-WebVTT generator (zero-dep fetch + FormData, requires GROQ_API_KEY).
 * Default: whisper-large-v3 -> auto 1x fallback to whisper-large-v3-turbo on 429.
 * Exit code 42: both models rate-limited (STOP and inform user).
 */

import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

const API_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const PRIMARY_MODEL = "whisper-large-v3";
const FALLBACK_MODEL = "whisper-large-v3-turbo";
const EXIT_LIMIT = 42;

class LimitError extends Error {}

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const k = argv[i].slice(2);
    const next = argv[i + 1];
    const isBool = !next || next.startsWith("--");
    flags[k] = isBool ? true : next;
    if (!isBool) i++;
  }
  return flags;
}

const stripTags = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/\|([^|]+)\|/g, " $1 ").replace(/\s+/g, " ").trim();

function fmtVtt(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const pad = (n, d = 2) => String(n).padStart(d, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor((ms / 60000) % 60))}:${pad(Math.floor((ms / 1000) % 60))}.${pad(ms % 1000, 3)}`;
}

export function wordsToVtt(words, offsetSec = 0) {
  const cues = [];
  let buf = [], chars = 0, prevEnd = 0;

  const flush = () => {
    if (!buf.length) return;
    const start = Math.max(prevEnd, buf[0].start + offsetSec);
    const end = Math.max(buf.at(-1).end + offsetSec, start + 0.35);
    prevEnd = end;
    cues.push(`${cues.length + 1}\n${fmtVtt(start)} --> ${fmtVtt(end)}\n${buf.map((w) => w.word).join(" ")}`);
    buf = [];
    chars = 0;
  };

  for (const w of words) {
    const t = String(w.word || "").trim();
    if (!t) continue;
    const prev = buf.at(-1);
    const gap = prev ? w.start - prev.end : 0;
    const endSent = prev ? /[.!?…]$/.test(prev.word) : false;
    const endClause = prev ? /[,;:—–-]$/.test(prev.word) : false;
    if (buf.length && (gap >= 0.45 || endSent || (endClause && chars >= 16) || buf.length >= 8 || chars + t.length + 1 > 42)) {
      flush();
    }
    buf.push({ start: w.start, end: w.end, word: t });
    chars += (buf.length > 1 ? 1 : 0) + t.length;
  }
  flush();
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

async function transcribe({ audioPath, model, fallbackModel, lang, prompt }) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY is not set.");
  const buf = fs.readFileSync(audioPath);
  const models = fallbackModel && fallbackModel !== model ? [model, fallbackModel] : [model];

  for (let i = 0; i < models.length; i++) {
    const m = models[i];
    const form = new FormData();
    form.append("file", new Blob([buf]), path.basename(audioPath));
    form.append("model", m);
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    form.append("timestamp_granularities[]", "segment");
    form.append("temperature", "0");
    if (lang) form.append("language", lang);
    if (prompt) form.append("prompt", prompt.slice(0, 800));

    const res = await fetch(API_URL, { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    if (res.ok) return { data: json, model: m };

    if (res.status === 429) {
      if (i + 1 < models.length) {
        console.warn(`[groq] ${m} rate-limited; falling back to ${models[i + 1]}...`);
        continue;
      }
      throw new LimitError(`Rate limit reached on ${models.join(" and ")}.`);
    }
    throw new Error(`Groq HTTP ${res.status}: ${json?.error?.message || text.slice(0, 300)}`);
  }
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help || !flags.audio) {
    console.log(`Usage: node vtt.mjs --audio <narration.wav> --out <subtitles.vtt> [--json-out <transcript.json>] [--manifest <script.json>] [--offset-sec 0] [--lang id|en] [--force]
Options: --model (${PRIMARY_MODEL}), --fallback-model (${FALLBACK_MODEL}), --no-fallback`);
    return;
  }

  const outPath = flags.out || "public/audio/narration/subtitles.vtt";
  const offsetSec = Number(flags["offset-sec"] || 0);
  const model = flags.model || PRIMARY_MODEL;
  const fallbackModel = flags["no-fallback"] ? null : flags["fallback-model"] || (model === PRIMARY_MODEL ? FALLBACK_MODEL : null);

  let prompt = flags.prompt || null;
  if (!prompt && flags.manifest) {
    const m = JSON.parse(fs.readFileSync(flags.manifest, "utf8"));
    prompt = (m.scenes || [])
      .map((s) => (s.turns?.length ? s.turns.map((t) => t.text).join(" ") : s.text || ""))
      .map(stripTags)
      .filter(Boolean)
      .join(" ")
      .slice(0, 800) || null;
  }

  const audioHash = crypto.createHash("sha256").update(fs.readFileSync(flags.audio)).digest("hex").slice(0, 16);
  const cachePath = path.join(path.dirname(path.resolve(flags.audio)), ".groq-cache.json");
  const cacheKey = crypto.createHash("sha256").update(JSON.stringify({ audioHash, model, lang: flags.lang || null, prompt })).digest("hex").slice(0, 16);
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cachePath, "utf8")); } catch {}

  let data, usedModel = model, cached = false;
  if (!flags.force && cache[cacheKey]) {
    ({ data, model: usedModel } = cache[cacheKey]);
    cached = true;
  } else {
    const res = await transcribe({ audioPath: flags.audio, model, fallbackModel, lang: flags.lang || null, prompt });
    data = res.data;
    usedModel = res.model;
    cache[cacheKey] = res;
    fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2));
  }

  const words = data.words || [];
  const vtt = words.length
    ? wordsToVtt(words, offsetSec)
    : `WEBVTT\n\n${(data.segments || []).map((s, i) => `${i + 1}\n${fmtVtt(s.start + offsetSec)} --> ${fmtVtt(s.end + offsetSec)}\n${String(s.text || "").trim()}`).join("\n\n")}\n`;

  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, vtt);

  if (flags["json-out"]) {
    fs.mkdirSync(path.dirname(path.resolve(flags["json-out"])), { recursive: true });
    fs.writeFileSync(
      flags["json-out"],
      JSON.stringify({ model: usedModel, duration: data.duration, text: data.text, words, segments: data.segments }, null, 2) + "\n"
    );
  }

  console.log(JSON.stringify({ out: outPath, model: usedModel, cached, durationSec: Number((data.duration || 0).toFixed(3)), words: words.length }));
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isDirect) {
  main().catch((err) => {
    if (err instanceof LimitError) {
      console.error(`[RATE_LIMIT] ${err.message} Stop and inform the user.`);
      process.exit(EXIT_LIMIT);
    }
    console.error(err?.message || err);
    process.exit(1);
  });
}
