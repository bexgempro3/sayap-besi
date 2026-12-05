#!/usr/bin/env node
/**
 * Gemini 3.8 TTS generator (zero-dep native fetch, requires GEMINI_API_KEY).
 * Default: gemini-3.8-flash-tts -> auto 1x fallback to gemini-3.8-flash-lite-tts on 429.
 * Exit code 42: both models rate-limited (STOP and inform user).
 */

import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

const API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const PRIMARY_MODEL = "gemini-3.8-flash-tts";
const FALLBACK_MODEL = "gemini-3.8-flash-lite-tts";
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

function makeItem({ text, speaker, style }) {
  const item = { type: "text", text };
  const meta = { type: "speech_metadata" };
  if (speaker) meta.speaker = speaker;
  if (style?.trim()) meta.style = style.trim();
  if (meta.speaker || meta.style) item.annotations = [meta];
  return item;
}

function buildPayload(manifest) {
  const scenes = (manifest.scenes || []).filter((s) => s.text || s.turns?.length);
  const defaultStyle = manifest.defaultStyle || "";
  const speakers = Array.isArray(manifest.speakers) && manifest.speakers.length ? manifest.speakers : null;

  if (speakers) {
    const content = [];
    scenes.forEach((s, si) => {
      const turns = s.turns?.length ? s.turns : [{ speaker: s.speaker || speakers[0].speaker, style: s.style, text: s.text }];
      turns.forEach((t, ti) => {
        const pause = si < scenes.length - 1 && ti === turns.length - 1 ? " <long pause>" : "";
        content.push(makeItem({ speaker: t.speaker, style: t.style ?? defaultStyle, text: `${t.text.trim()}${pause}` }));
      });
    });
    return { content, speechConfig: { speakers } };
  }

  const voice = manifest.defaultVoice || manifest.voice || "Kore";
  const styles = new Set(scenes.map((s) => (s.style ?? defaultStyle).trim()));
  const content =
    styles.size <= 1
      ? [makeItem({ text: scenes.map((s) => s.text.trim()).join(" <long pause> "), style: scenes[0]?.style ?? defaultStyle })]
      : scenes.map((s, i) =>
          makeItem({ text: i < scenes.length - 1 ? `${s.text.trim()} <long pause>` : s.text.trim(), style: s.style ?? defaultStyle })
        );
  return { content, speechConfig: [{ voice }] };
}

function extractAudio(json) {
  if (json?.output_audio?.data) return json.output_audio.data;
  for (const step of [...(json?.steps || [])].reverse()) {
    const audio = (step?.content || []).findLast?.((c) => c?.type === "audio" && c?.data);
    if (audio) return audio.data;
  }
  throw new Error("No audio data in Gemini TTS response.");
}

export function wavDurationSec(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF") return 0;
  let off = 12, byteRate = 48000, dataSize = buf.length - 44;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "fmt ") byteRate = buf.readUInt32LE(off + 16) || byteRate;
    else if (id === "data") { dataSize = Math.min(size, buf.length - off - 8); break; }
    off += 8 + size + (size % 2);
  }
  return Number((dataSize / byteRate).toFixed(3));
}

async function generate({ content, speechConfig, model, fallbackModel }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set.");

  const models = fallbackModel && fallbackModel !== model ? [model, fallbackModel] : [model];
  for (let i = 0; i < models.length; i++) {
    const m = models[i];
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: m,
        input: [{ type: "user_input", content }],
        response_format: { type: "audio" },
        generation_config: { speech_config: speechConfig },
      }),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    if (res.ok) return { wav: Buffer.from(extractAudio(json), "base64"), model: m };

    if (res.status === 429 || json?.error?.status === "RESOURCE_EXHAUSTED") {
      if (i + 1 < models.length) {
        console.warn(`[tts] ${m} rate-limited; falling back to ${models[i + 1]}...`);
        continue;
      }
      throw new LimitError(`Rate limit reached on ${models.join(" and ")}.`);
    }
    throw new Error(`Gemini TTS HTTP ${res.status}: ${json?.error?.message || text.slice(0, 300)}`);
  }
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help || (!flags.manifest && !flags.text)) {
    console.log(`Usage:
  node tts.mjs --manifest <script.json> --out <narration.wav> [--force]
  node tts.mjs --text "..." --out <clip.wav> [--voice Kore] [--style "calm"]
Options: --model (${PRIMARY_MODEL}), --fallback-model (${FALLBACK_MODEL}), --no-fallback`);
    return;
  }

  const outPath = flags.out || "public/audio/narration/narration.wav";
  const manifest = flags.manifest ? JSON.parse(fs.readFileSync(flags.manifest, "utf8")) : null;
  const model = flags.model || manifest?.model || PRIMARY_MODEL;
  const fallbackModel = flags["no-fallback"] ? null : flags["fallback-model"] || (model === PRIMARY_MODEL ? FALLBACK_MODEL : null);
  const req = manifest
    ? buildPayload(manifest)
    : { content: [makeItem({ text: flags.text, style: flags.style })], speechConfig: [{ voice: flags.voice || "Kore" }] };

  const outDir = path.dirname(path.resolve(outPath));
  fs.mkdirSync(outDir, { recursive: true });
  const cachePath = path.join(outDir, ".tts-cache.json");
  const hash = crypto.createHash("sha256").update(JSON.stringify({ model, req })).digest("hex").slice(0, 16);
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cachePath, "utf8")); } catch {}

  let wav, usedModel = model, cached = false;
  if (!flags.force && cache[path.basename(outPath)] === hash && fs.existsSync(outPath)) {
    wav = fs.readFileSync(outPath);
    cached = true;
  } else {
    const res = await generate({ ...req, model, fallbackModel });
    wav = res.wav;
    usedModel = res.model;
    fs.writeFileSync(outPath, wav);
    cache[path.basename(outPath)] = hash;
    fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2));
  }

  console.log(JSON.stringify({ out: outPath, model: usedModel, cached, durationSec: wavDurationSec(wav) }));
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
