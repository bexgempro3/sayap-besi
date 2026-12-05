#!/usr/bin/env node
/**
 * Multi-worker Playwright -> FFmpeg renderer for index.html films (window.DUR + window.READY + window.render(t)).
 * Optionally runs two-pass EBU R128 loudnorm and muxes an audio mix into the final MP4.
 *
 * Usage:
 *   node render.mjs <filmDir>
 *     [--out out/film.mp4] [--fps 24] [--size 1280x720] [--workers 2]
 *     [--crf 23] [--preset fast] [--dur <sec>] [--chunk <idx>/<total>]
 *     [--mux-only <video.mp4>]
 *     [--audio public/audio/mix.wav] [--lufs -14] [--no-loudnorm]
 *     [--angle metal|gl|vulkan|swiftshader|default] [--q key=val]
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync, spawn } from "node:child_process";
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

function runFfmpegCapture(args) {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    p.stderr.on("data", (d) => (stderr += d.toString("utf8")));
    p.on("error", reject);
    p.on("close", (code) => {
      if (code === 0) resolve(stderr);
      else reject(new Error(`ffmpeg exited ${code}:\n${stderr.slice(-800)}`));
    });
  });
}

async function muxWithLoudnorm(videoPath, audioPath, finalPath, { lufs = -14, loudnorm = true } = {}) {
  if (!fs.existsSync(audioPath)) throw new Error(`Audio file not found: ${audioPath}`);

  let af = "aformat=sample_rates=48000:channel_layouts=stereo,apad";
  if (loudnorm) {
    const stderr = await runFfmpegCapture([
      "-hide_banner",
      "-i",
      audioPath,
      "-af",
      `loudnorm=I=${lufs}:TP=-1.0:LRA=11:print_format=json`,
      "-f",
      "null",
      "-",
    ]);
    const match = stderr.match(/\{\s*"input_i"[\s\S]*?\}/);
    if (match) {
      const m = JSON.parse(match[0]);
      if (Number.isFinite(Number(m.input_i)) && Number(m.input_i) > -70) {
        af =
          `loudnorm=I=${lufs}:TP=-1.0:LRA=11:linear=true` +
          `:measured_I=${m.input_i}:measured_TP=${m.input_tp}` +
          `:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}` +
          `:offset=${m.target_offset},aformat=sample_rates=48000:channel_layouts=stereo,apad`;
      }
    }
  }

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-i",
      videoPath,
      "-i",
      audioPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "copy",
      "-af",
      af,
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-shortest",
      "-movflags",
      "+faststart",
      finalPath,
    ],
    { stdio: "inherit" }
  );
}

async function main() {
  const { flags, pos } = parseArgs(process.argv.slice(2));
  if (flags["mux-only"]) {
    const outPath = path.resolve(flags.out || "out/film.mp4");
    const audioPath = path.resolve(flags.audio);
    const lufs = Number(flags.lufs ?? -14);
    const loudnorm = !flags["no-loudnorm"];
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    console.log(`Muxing ${flags["mux-only"]} + ${flags.audio} (${loudnorm ? `loudnorm ${lufs} LUFS` : "direct"})...`);
    await muxWithLoudnorm(path.resolve(flags["mux-only"]), audioPath, outPath, { lufs, loudnorm });
    return;
  }
  if (flags.help || !pos.length) {
    console.log(
      "Usage: node render.mjs <filmDir> [--out out/film.mp4] [--fps 24] [--size 1280x720] " +
        "[--workers 2] [--crf 23] [--preset fast] [--dur sec] [--audio mix.wav] [--lufs -14] [--angle backend]"
    );
    process.exit(flags.help ? 0 : 2);
  }

  const filmDir = path.resolve(pos[0]);
  const outPath = path.resolve(flags.out || path.join(filmDir, "out/film.mp4"));
  const fps = Number(flags.fps || 24);
  const reqWorkers = Number(flags.workers || 2);
  const crf = String(flags.crf ?? 23);
  const preset = String(flags.preset || "fast");
  const { width, height } = parseSize(flags.size || "1280x720");
  const audioPath = flags.audio ? path.resolve(flags.audio) : null;
  const lufs = Number(flags.lufs ?? -14);
  const loudnorm = !flags["no-loudnorm"];

  if (!(fps > 0) || !Number.isInteger(reqWorkers) || reqWorkers < 1) {
    throw new Error("--fps must be > 0 and --workers must be an integer >= 1");
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const playwright = loadPlaywright(filmDir);
  const srv = await startServer(filmDir);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cinecode-"));
  const childProcs = new Set();
  const activePages = new Set();

  const cleanup = () => {
    for (const p of childProcs) {
      try {
        p.kill("SIGKILL");
      } catch {}
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  };
  process.on("exit", cleanup);
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => {
      cleanup();
      process.exit(128 + (sig === "SIGINT" ? 2 : 15));
    });
  }

  try {
    let dur = flags.dur ? Number(flags.dur) : NaN;
    if (!Number.isFinite(dur) || dur <= 0) {
      const probe = await openFilmPage(playwright, srv.url, {
        width,
        height,
        angle: flags.angle,
        query: flags.q || "",
      });
      dur = await probe.page.evaluate(() => Number(window.DUR));
      await probe.close();
      if (!Number.isFinite(dur) || dur <= 0) {
        throw new Error("Page must set window.DUR > 0 (or pass --dur <seconds>).");
      }
    }

    const totalFrames = Math.max(1, Math.ceil(dur * fps));
    let rangeStart = 0;
    let rangeEnd = totalFrames;
    if (flags.chunk) {
      const [cIdx, cTot] = String(flags.chunk).split("/").map(Number);
      if (!Number.isInteger(cIdx) || !Number.isInteger(cTot) || cIdx < 0 || cIdx >= cTot) {
        throw new Error(`Invalid --chunk "${flags.chunk}" (expected idx/total, e.g. 0/16)`);
      }
      const perChunk = Math.ceil(totalFrames / cTot);
      rangeStart = cIdx * perChunk;
      rangeEnd = Math.min(totalFrames, rangeStart + perChunk);
    }
    const chunkFrames = Math.max(0, rangeEnd - rangeStart);
    const workers = Math.min(reqWorkers, Math.max(1, chunkFrames));
    const perWorker = Math.ceil(chunkFrames / workers);
    const t0 = Date.now();
    console.log(`Rendering frames [${rangeStart}..${rangeEnd}) of ${totalFrames} (${dur.toFixed(2)}s @ ${fps}fps, ${width}x${height}) with ${workers} worker(s)...`);

    let abortErr = null;
    const segFiles = [];

    await Promise.all(
      Array.from({ length: workers }, async (_, w) => {
        const start = rangeStart + w * perWorker;
        const end = Math.min(rangeEnd, start + perWorker);
        if (start >= end) return;

        const segName = `seg_${w}.mp4`;
        segFiles[w] = segName;

        const ctx = await openFilmPage(playwright, srv.url, {
          width,
          height,
          angle: flags.angle,
          query: flags.q || "",
          quiet: w > 0,
        });
        activePages.add(ctx);

        const ff = spawn(
          "ffmpeg",
          [
            "-y",
            "-loglevel",
            "error",
            "-f",
            "image2pipe",
            "-framerate",
            String(fps),
            "-c:v",
            "mjpeg",
            "-i",
            "-",
            "-c:v",
            "libx264",
            "-preset",
            preset,
            "-crf",
            crf,
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            segName,
          ],
          { cwd: tmpDir, stdio: ["pipe", "inherit", "inherit"] }
        );
        childProcs.add(ff);

        let ffErr = null;
        const closed = new Promise((resolve) => {
          ff.on("error", (e) => {
            ffErr = e.code === "ENOENT" ? new Error("ffmpeg is not installed or not on PATH") : e;
            resolve(-1);
          });
          ff.on("close", (code) => {
            childProcs.delete(ff);
            resolve(code);
          });
        });
        ff.stdin.on("error", () => {
          ffErr ??= new Error(`ffmpeg stdin closed early in worker ${w}`);
        });

        try {
          for (let f = start; f < end && !ffErr && !abortErr; f++) {
            await ctx.page.evaluate(async (sec) => {
              await window.render(sec);
            }, f / fps);
            if (ctx.getFatal()) {
              abortErr ??= ctx.getFatal();
              break;
            }
            const buf = await ctx.page.screenshot({ type: "jpeg", quality: 95 });
            if (ffErr || abortErr) break;
            if (!ff.stdin.write(buf)) {
              await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), closed]);
            }
            if ((f - start) % 60 === 0 || f === end - 1) {
              const lost = await ctx.glLost();
              if (lost) {
                abortErr ??= new Error(`WebGL context lost (${lost}) in worker ${w} near frame ${f}. Try --angle swiftshader.`);
                break;
              }
              if ((f - start) % 60 === 0) {
                const elapsed = ((Date.now() - t0) / 1000).toFixed(0);
                console.log(`[w${w}] ${f - start}/${end - start} (${elapsed}s)`);
              }
            }
          }
        } finally {
          ff.stdin.end();
          const code = await closed;
          activePages.delete(ctx);
          await ctx.close();
          if (!abortErr && (ffErr || code !== 0)) {
            abortErr = ffErr || new Error(`ffmpeg exited with code ${code} in worker ${w}`);
          }
        }
      })
    );

    if (abortErr) throw abortErr;

    const validSegs = segFiles.filter(Boolean);
    const mergedVideo = path.join(tmpDir, "video.mp4");
    if (validSegs.length === 1) {
      fs.renameSync(path.join(tmpDir, validSegs[0]), mergedVideo);
    } else {
      const listPath = path.join(tmpDir, "segs.txt");
      fs.writeFileSync(listPath, validSegs.map((s) => `file '${s}'`).join("\n") + "\n");
      execFileSync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "segs.txt", "-c", "copy", "-movflags", "+faststart", "video.mp4"],
        { cwd: tmpDir, stdio: "inherit" }
      );
    }

    if (audioPath) {
      console.log(`Muxing audio (${loudnorm ? `loudnorm ${lufs} LUFS` : "direct"})...`);
      await muxWithLoudnorm(mergedVideo, audioPath, outPath, { lufs, loudnorm });
    } else {
      fs.copyFileSync(mergedVideo, outPath);
    }

    const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
    console.log(`Done -> ${path.relative(process.cwd(), outPath)} (${sizeMb} MB, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } finally {
    for (const p of activePages) await p.close();
    await srv.close();
    cleanup();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
