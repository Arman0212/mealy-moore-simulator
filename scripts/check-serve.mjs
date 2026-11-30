#!/usr/bin/env node
// Smoke check for the static site — "does every file the browser asks for exist,
// and does every import name actually exist in the module it is imported from?"
//
// Usage:
//   node scripts/check-serve.mjs                 # starts its own tiny static server
//   node scripts/check-serve.mjs http://localhost:5173/   # check an already-running server
//                                                        # (e.g. `npx serve . -l 5173`)
//   node scripts/check-serve.mjs --browser       # also load the page in headless Chrome
//                                                # (if installed) and report console errors
//
// What it does:
//   1. GET index.html, collect every <script src> and <link href> (local paths only).
//   2. Starting from each <script type="module">, follow every static
//      `import … from "…"` / `export … from "…"` recursively, GET each file and expect 200.
//   3. For named imports (`import { a, b as c } from "./x.js"`), check that x.js
//      really exports `a` and `b`. A missing export is exactly the kind of mistake that
//      only shows up as a console error in the browser, so we catch it here instead.
// Exit code 0 = all good, 1 = problems found (they are listed).

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const wantBrowser = args.includes("--browser");
const externalBase = args.find((a) => /^https?:\/\//.test(a));

const MIME = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml",
};

/** Minimal static file server rooted at the project folder (no dependencies). */
function startServer() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end("not found"); return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/** Names a module exports (good enough for this code base's plain ES module style). */
function exportedNames(src) {
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const bits = part.trim().split(/\s+as\s+/);
      if (bits[0]) names.add((bits[1] || bits[0]).trim());
    }
  }
  if (/export\s+default\b/.test(src)) names.add("default");
  return names;
}

/** Static imports of a module: [{ spec, names: [..] | null (namespace / side-effect) }]. */
function importsOf(src) {
  const out = [];
  // Only statements that start a line, and the clause may not cross a ";" — so the
  // word "from" inside strings or comments is not mistaken for an import.
  const re = /^[ \t]*(?:import|export)\b([^;'"]*?)\bfrom\s*["']([^"']+)["']|^[ \t]*import\s*["']([^"']+)["']/gm;
  for (const m of src.matchAll(re)) {
    if (m[3]) { out.push({ spec: m[3], names: [] }); continue; }
    const clause = m[1].trim();
    const names = [];
    const braces = clause.match(/\{([^}]*)\}/);
    if (braces) {
      for (const part of braces[1].split(",")) {
        const n = part.trim().split(/\s+as\s+/)[0].trim();
        if (n) names.push(n);
      }
    }
    // default import: `import foo from` or `import foo, { … } from`
    const def = clause.match(/^([A-Za-z_$][\w$]*)\s*(,|$)/);
    if (def && !clause.startsWith("*")) names.push("default");
    out.push({ spec: m[2], names });
  }
  return out;
}

async function main() {
  let server = null;
  let base = externalBase;
  if (!base) {
    server = await startServer();
    base = `http://127.0.0.1:${server.address().port}/`;
  }
  console.log(`Checking ${base}`);

  const problems = [];
  const fetched = new Map(); // url -> text | null

  async function get(url) {
    if (fetched.has(url)) return fetched.get(url);
    let text = null;
    try {
      const res = await fetch(url);
      if (res.status !== 200) problems.push(`${res.status} ${url}`);
      else text = await res.text();
    } catch (e) {
      problems.push(`fetch failed ${url}: ${e.message}`);
    }
    fetched.set(url, text);
    return text;
  }

  const html = await get(base);
  if (html == null) throw new Error("index.html could not be loaded");

  const moduleEntries = [];
  for (const m of html.matchAll(/<(script|link)\b([^>]*)>/g)) {
    const attrs = m[2];
    const ref = (attrs.match(/\b(?:src|href)\s*=\s*["']([^"']+)["']/) || [])[1];
    if (!ref || /^(https?:)?\/\//.test(ref) || ref.startsWith("data:")) continue;
    const url = new URL(ref, base).href;
    await get(url);
    if (m[1] === "script" && /type\s*=\s*["']module["']/.test(attrs)) moduleEntries.push(url);
  }

  // Walk the module graph breadth-first.
  const queue = [...moduleEntries];
  const seen = new Set(queue);
  while (queue.length) {
    const url = queue.shift();
    const src = await get(url);
    if (src == null) continue;
    for (const { spec, names } of importsOf(src)) {
      if (!spec.startsWith(".") && !spec.startsWith("/")) {
        problems.push(`bare import "${spec}" in ${url} (no bundler — browsers can't resolve it)`);
        continue;
      }
      const target = new URL(spec, url).href;
      const targetSrc = await get(target);
      if (targetSrc != null && names.length) {
        const exported = exportedNames(targetSrc);
        for (const n of names) {
          if (!exported.has(n)) problems.push(`${url} imports "${n}" but ${target} does not export it`);
        }
      }
      if (!seen.has(target)) { seen.add(target); queue.push(target); }
    }
  }

  console.log(`  ${fetched.size} files fetched, ${seen.size} ES modules followed.`);

  if (wantBrowser) problems.push(...(await browserCheck(base)));

  if (server) server.close();

  if (problems.length) {
    console.error(`\n✖ ${problems.length} problem(s):`);
    for (const p of problems) console.error("  - " + p);
    process.exit(1);
  }
  console.log("✔ All files return 200 and every named import resolves.");
}

/**
 * Optional: load the page in headless Chrome and scan its console log for errors.
 * Chrome prints console messages to stderr with --enable-logging=stderr.
 * Returns a list of problems (empty if Chrome isn't installed — it's only a bonus check).
 * NB: must be an async spawn — spawnSync would block this process, and with it our own
 * static server, so Chrome would never receive the page.
 */
async function browserCheck(base) {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const chrome = candidates.find((c) => fs.existsSync(c));
  if (!chrome) { console.log("  (headless Chrome not found — skipping browser check)"); return []; }

  const profile = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "mm-check-"));
  const r = await new Promise((resolve) => {
    const child = spawn(chrome, [
      "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
      `--user-data-dir=${profile}`, "--enable-logging=stderr", "--v=0",
      "--virtual-time-budget=4000", "--dump-dom", base,
    ]);
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => child.kill(), 60000);
    child.on("close", () => { clearTimeout(timer); resolve({ stdout, stderr }); });
  });
  fs.rmSync(profile, { recursive: true, force: true });

  const stderr = r.stderr || "";
  const consoleLines = stderr.split("\n").filter((l) => /CONSOLE|Uncaught|SyntaxError|TypeError|ReferenceError/.test(l));
  // Chrome's stderr log tags every console message as INFO (it doesn't keep the
  // log/warn/error level), so we can't tell them apart. The app is meant to log nothing,
  // so ANY console output counts as a problem.
  const errors = consoleLines;
  const dom = r.stdout || "";
  const out = [];
  if (!dom.includes("<html")) out.push("headless Chrome did not return a DOM");
  // The app renders the Cytoscape canvas into the graph panes once main.js has run.
  if (dom && !/<canvas/i.test(dom)) out.push("page loaded but no graph <canvas> was rendered (main.js likely failed)");
  for (const e of errors) out.push("browser console: " + e.trim());
  console.log(`  headless Chrome: ${consoleLines.length} console line(s), ${errors.length} error(s).`);
  return out;
}

main().catch((e) => { console.error(e); process.exit(1); });
