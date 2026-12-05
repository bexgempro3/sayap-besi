import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".hdr": "application/octet-stream",
  ".exr": "application/octet-stream",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".vtt": "text/vtt; charset=utf-8",
  ".srt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
};

const WATCH_GL_LOST = `(() => {
  const own = new WeakSet(), wrapped = new WeakSet(), lost = new Set();
  const label = (c) => (c && c.id ? "canvas#" + c.id : "canvas");
  for (const C of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) {
    if (!C) continue;
    const orig = C.prototype.getExtension;
    C.prototype.getExtension = function (name) {
      const ext = orig.apply(this, arguments), cv = this.canvas;
      if (ext && /^webgl_lose_context$/i.test(name) && !wrapped.has(ext)) {
        wrapped.add(ext);
        const lose = ext.loseContext;
        ext.loseContext = function () { own.add(cv); return lose.apply(this, arguments); };
      }
      return ext;
    };
  }
  addEventListener("webglcontextlost", (e) => {
    if (own.has(e.target)) return;
    lost.add(e.target);
    window.__cinecodeGlLost = label(e.target);
  }, true);
  addEventListener("webglcontextrestored", (e) => {
    own.delete(e.target);
    lost.delete(e.target);
    window.__cinecodeGlLost = lost.size ? label([...lost][0]) : null;
  }, true);
})();`;

export function parseSize(str = "1280x720") {
  const m = String(str).match(/^(\d+)x(\d+)$/i);
  if (!m) throw new Error(`Invalid --size "${str}" (expected WxH, e.g. 1280x720)`);
  const width = Number(m[1]);
  const height = Number(m[2]);
  if (width < 16 || height < 16) throw new Error(`Size too small: ${str}`);
  return { width, height };
}

export function loadPlaywright(filmDir) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const roots = new Set();
  for (const start of [path.resolve(filmDir || "."), process.cwd(), here]) {
    let cur = path.resolve(start);
    while (true) {
      roots.add(cur);
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  }
  for (const dir of roots) {
    for (const pkg of ["playwright-core", "playwright"]) {
      const candidate = path.join(dir, "node_modules", pkg, "package.json");
      if (fs.existsSync(candidate)) {
        const req = createRequire(candidate);
        return req(path.join(dir, "node_modules", pkg));
      }
    }
  }
  throw new Error(
    "playwright-core not found in node_modules. Install it in your project:\n" +
      "  npm i playwright-core && npx playwright-core install chromium-headless-shell"
  );
}

function findNodeModulesDirs(filmDir) {
  const dirs = [];
  const seen = new Set();
  for (const start of [path.resolve(filmDir), process.cwd()]) {
    let cur = path.resolve(start);
    while (true) {
      const nm = path.join(cur, "node_modules");
      if (!seen.has(nm) && fs.existsSync(nm)) {
        seen.add(nm);
        dirs.push(nm);
      }
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  }
  return dirs;
}

export async function startServer(filmDir) {
  const root = path.resolve(filmDir);
  if (!fs.existsSync(path.join(root, "index.html"))) {
    throw new Error(`No index.html found in ${root}`);
  }
  const nmDirs = findNodeModulesDirs(root);

  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");

    let filePath = null;
    const primary = path.resolve(root, rel);
    const inDir = (p, base) => p === base || p.startsWith(base + path.sep);
    if (inDir(primary, root) && fs.existsSync(primary) && fs.statSync(primary).isFile()) {
      filePath = primary;
    } else if (rel.startsWith("node_modules/")) {
      const sub = rel.slice("node_modules/".length);
      for (const nm of nmDirs) {
        const candidate = path.resolve(nm, sub);
        if (inDir(candidate, nm) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          filePath = candidate;
          break;
        }
      }
    }

    if (!filePath) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise((r) => server.close(() => r())),
  };
}

let warnedSoftwareGL = false;

export async function openFilmPage(
  playwright,
  url,
  { width = 1280, height = 720, angle, query = "", timeoutMs = 120000, quiet = false } = {}
) {
  const chosenAngle = angle || process.env.CINECODE_ANGLE || (process.platform === "darwin" ? "metal" : "default");
  const launchArgs = [
    ...(chosenAngle !== "default" ? [`--use-angle=${chosenAngle}`] : []),
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--font-render-hinting=none",
    "--force-color-profile=srgb",
  ];

  let browser;
  try {
    browser = await playwright.chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROME || undefined,
      args: launchArgs,
    });
  } catch (err) {
    if (/Executable doesn't exist|playwright install/i.test(String(err.message))) {
      throw new Error(
        "Headless Chromium is not installed for playwright-core. Run:\n" +
          "  npx playwright-core install chromium-headless-shell\n" +
          "(or set PLAYWRIGHT_CHROME=/path/to/chromium)"
      );
    }
    throw err;
  }

  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.addInitScript(WATCH_GL_LOST);

  let fatalError = null;
  const setFatal = (msg) => {
    if (!fatalError) fatalError = new Error(msg);
  };

  page.on("pageerror", (e) => {
    console.error(`[pageerror] ${e.message}`);
    setFatal(`Page JS error: ${e.message}`);
  });
  page.on("console", (m) => {
    const txt = m.text();
    if (m.type() === "error" && !/^Failed to load resource/.test(txt)) {
      console.error(`[console.error] ${txt.slice(0, 300)}`);
    } else if (/too many active webgl contexts/i.test(txt)) {
      console.error(`[webgl] ${txt.slice(0, 300)}`);
    }
  });
  page.on("response", (r) => {
    if (r.status() < 400) return;
    const p = new URL(r.url()).pathname;
    if (p === "/favicon.ico") return;
    const type = r.request().resourceType();
    const msg = `[http ${r.status()}] ${p} (${type})`;
    console.error(msg);
    if (type === "document" || type === "script") setFatal(`Failed to load required ${type}: ${p} (${r.status()})`);
  });

  const targetUrl = query ? `${url}?${query.replace(/^\?/, "")}` : url;
  await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  if (fatalError) {
    await browser.close();
    throw fatalError;
  }

  const slowHint = setTimeout(() => {
    console.error("Waiting >15s for window.READY = true ...");
  }, 15000);
  try {
    await page.waitForFunction(() => window.READY === true, null, { timeout: timeoutMs });
  } catch (err) {
    await browser.close();
    throw fatalError || new Error(`Timed out waiting for window.READY = true: ${err.message}`);
  } finally {
    clearTimeout(slowHint);
  }
  if (fatalError) {
    await browser.close();
    throw fatalError;
  }

  const hasRender = await page.evaluate(() => typeof window.render === "function");
  if (!hasRender) {
    await browser.close();
    throw new Error("Page did not define window.render = (t) => { ... }");
  }

  const glLost = async () => page.evaluate(() => window.__cinecodeGlLost || null);
  const lost = await glLost();
  if (lost) {
    await browser.close();
    throw new Error(`WebGL context lost (${lost}). Try --angle swiftshader or check GPU drivers.`);
  }

  if (!quiet && !warnedSoftwareGL) {
    warnedSoftwareGL = true;
    const renderer = await page.evaluate(() => {
      try {
        const c = document.createElement("canvas");
        const g = c.getContext("webgl2") || c.getContext("webgl");
        if (!g) return "";
        const ext = g.getExtension("WEBGL_debug_renderer_info");
        const name = ext ? String(g.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
        g.getExtension("WEBGL_lose_context")?.loseContext();
        return name;
      } catch {
        return "";
      }
    });
    if (/swiftshader|llvmpipe|software/i.test(renderer)) {
      console.error(`[note] WebGL running on software renderer (${renderer.slice(0, 72)}).`);
    }
  }

  return {
    browser,
    page,
    glLost,
    getFatal: () => fatalError,
    close: async () => {
      try {
        await browser.close();
      } catch {}
    },
  };
}
