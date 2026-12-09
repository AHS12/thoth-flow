#!/usr/bin/env node
/**
 * `pnpm bench`: runs the performance lab (examples/lab) in the Chrome installed on
 * this machine and writes the results to bench-results/. No extra dependencies:
 * Chrome is driven over its DevTools protocol with Node's built-in WebSocket.
 *
 * Chrome's background throttling is switched off, so a covered or minimised window
 * does not slow the run down, and Chrome's own counters give the main thread's CPU
 * share and the JS heap for every phase.
 *
 *   pnpm bench                      the quick set (smallest size of each group)
 *   pnpm bench --all                every scenario
 *   pnpm bench --scenarios=simple-10K-webgl2,rich-5K-canvas2d
 *   pnpm bench --frames=240         frames per phase (default 120)
 *   pnpm bench --headless           no window (GPU may be emulated: numbers differ)
 *   pnpm bench --publish            also copy the result to the website's Benchmarks page
 *   CHROME_PATH=/path/to/chrome     when Chrome is not found by itself
 */
import { execSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const labDistDefault = join(root, "examples", "lab", "dist");
let labDist = labDistDefault;
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  }),
);

// --lab=<folder>: a lab built against another version (see examples/lab/vite.config.ts).
if (typeof args.lab === "string") labDist = resolve(args.lab);

/** Chrome first, then other Chromium browsers (Edge, Brave, Chromium): they speak the same DevTools protocol. */
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const at = (base, ...rest) => (base ? join(base, ...rest) : "");
  const env = process.env;
  const candidates = {
    win32: [
      at(env.PROGRAMFILES, "Google", "Chrome", "Application", "chrome.exe"),
      at(env["PROGRAMFILES(X86)"], "Google", "Chrome", "Application", "chrome.exe"),
      at(env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe"),
      at(env["PROGRAMFILES(X86)"], "Microsoft", "Edge", "Application", "msedge.exe"),
      at(env.PROGRAMFILES, "Microsoft", "Edge", "Application", "msedge.exe"),
      at(env.PROGRAMFILES, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
      at(env.LOCALAPPDATA, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
    ],
    darwin: [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ],
    linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/microsoft-edge", "/usr/bin/brave-browser", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
  }[process.platform] ?? [];
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) throw new Error("No Chrome, Edge, Brave or Chromium found; set CHROME_PATH to one.");
  return found;
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

/** Serves the built lab on a free local port. */
function serve() {
  if (!existsSync(join(labDist, "index.html"))) throw new Error("Build the lab first: pnpm --filter @examples/lab build");
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/")).replace(/^([/\\])+/, "");
    const file = join(labDist, path === "" ? "index.html" : path);
    if (!file.startsWith(labDist) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

/** A minimal DevTools protocol client over Node's WebSocket. */
async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((ok, fail) => {
    socket.onopen = ok;
    socket.onerror = fail;
  });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id && pending.has(message.id)) {
      const { ok, fail } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) fail(new Error(message.error.message));
      else ok(message.result);
    } else if (message.method) {
      for (const listener of listeners.get(message.method) ?? []) listener(message.params);
    }
  };
  return {
    send: (method, params = {}) =>
      new Promise((ok, fail) => {
        const n = ++id;
        pending.set(n, { ok, fail });
        socket.send(JSON.stringify({ id: n, method, params }));
      }),
    on: (method, listener) => listeners.set(method, [...(listeners.get(method) ?? []), listener]),
    close: () => socket.close(),
  };
}

async function pageTarget(port) {
  for (let i = 0; i < 100; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Chrome is still starting.
    }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error("Chrome did not open a page.");
}

async function main() {
  // Written synchronously, so it shows even if the run is killed.
  const debug = (m) => args.verbose && writeSync(2, `[bench] ${m}\n`);
  // Find the browser before starting anything that would keep Node running.
  const browser = findChrome();
  // The source being measured: the commit, marked when src/ has uncommitted changes.
  const commit = (() => {
    try {
      const head = execSync("git rev-parse --short HEAD", { cwd: root }).toString().trim();
      return execSync("git status --porcelain -- src", { cwd: root }).toString().trim() ? `${head}+changes` : head;
    } catch {
      return null;
    }
  })();
  debug(`browser ${browser}`);
  const server = await serve();
  const appUrl = `http://127.0.0.1:${server.address().port}/`;
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(join(tmpdir(), "thoth-flow-bench-"));
  const chrome = spawn(
    browser,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=1400,1000",
      // Keep full-speed frames even when the window is covered.
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--enable-precise-memory-info",
      ...(args.headless ? ["--headless=new"] : []),
      appUrl,
    ],
    { stdio: "ignore" },
  );
  let cdp;
  try {
    debug("connecting");
    cdp = await connect(await pageTarget(port));
    debug("connected");
    await cdp.send("Runtime.enable");
    // The page reports progress with console.log; show it here.
    cdp.on("Runtime.consoleAPICalled", ({ type, args: values }) => {
      if (type === "log") console.log("  " + values.map((v) => v.value ?? v.description ?? "").join(" "));
    });
    await cdp.send("Performance.enable", { timeDomain: "timeTicks" });
    for (let i = 0; i < 100; i++) {
      const ready = await cdp.send("Runtime.evaluate", { expression: "!!window.thothLab", returnByValue: true });
      if (ready.result.value) break;
      await new Promise((ok) => setTimeout(ok, 100));
    }

    // Per-phase CPU and heap: the page calls this binding at the start and end of each phase.
    const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
    let started = null;
    await cdp.send("Runtime.addBinding", { name: "__labHook" });
    cdp.on("Runtime.bindingCalled", async ({ name, payload }) => {
      if (name !== "__labHook") return;
      const event = JSON.parse(payload);
      const now = await metrics();
      let extra = {};
      if (event.at === "start") started = now;
      else if (started) {
        const wall = now.Timestamp - started.Timestamp;
        extra = { mainThreadCpuPercent: wall > 0 ? Math.round(((now.TaskDuration - started.TaskDuration) / wall) * 1000) / 10 : null };
      }
      await cdp.send("Runtime.evaluate", { expression: `window.__labResolve(${JSON.stringify(extra)})` });
    });

    const quick = (await cdp.send("Runtime.evaluate", { expression: "window.thothLab.quick", returnByValue: true })).result.value;
    const all = (await cdp.send("Runtime.evaluate", { expression: "window.thothLab.scenarios.map((s) => s.id)", returnByValue: true })).result.value;
    const ids = typeof args.scenarios === "string" ? args.scenarios.split(",") : args.all ? all : quick;
    const frames = Number(args.frames ?? 120);
    console.log(`Running ${ids.length} scenarios, ${frames} frames per phase…`);

    const run = await cdp.send("Runtime.evaluate", {
      expression: `window.thothLab.run(${JSON.stringify(ids)}, {
        frames: ${frames},
        hook: (event) => new Promise((resolve) => { window.__labResolve = resolve; window.__labHook(JSON.stringify(event)); }),
        onProgress: (done, total, r) => console.log(done + "/" + total + " " + r.id),
      })`,
      awaitPromise: true,
      returnByValue: true,
      timeout: 60 * 60 * 1000,
    });
    if (run.exceptionDetails) throw new Error(run.exceptionDetails.exception?.description ?? "The lab failed");
    const report = run.result.value;
    // The commit recorded when the run started: the source that was built and measured.
    report.environment.commit = commit;
    const markdown = (await cdp.send("Runtime.evaluate", { expression: `window.thothLabMarkdown(${JSON.stringify(report)})`, returnByValue: true })).result.value;

    const outDir = join(root, "bench-results");
    mkdirSync(outDir, { recursive: true });
    const stamp = report.environment.date.slice(0, 16).replace(/[:T]/g, "-");
    const base = join(outDir, `${stamp}-${report.environment.library}${typeof args.label === "string" ? `-${args.label}` : ""}`);
    writeFileSync(`${base}.json`, JSON.stringify(report, null, 2));
    writeFileSync(`${base}.md`, markdown);
    console.log(`\n${markdown}\nWrote ${base}.json and .md`);
    if (report.environment.throttled) console.warn("Warning: frames were throttled during this run.");
    if (args.publish) {
      const target = join(root, "website", "src", "data", "benchmarks.json");
      mkdirSync(join(root, "website", "src", "data"), { recursive: true });
      writeFileSync(target, JSON.stringify(report, null, 2));
      console.log(`Published to ${target}`);
    }
  } finally {
    cdp?.close();
    chrome.kill();
    server.close();
    // Chrome may still hold the profile for a moment.
    setTimeout(() => rmSync(profile, { recursive: true, force: true }), 1500);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
