import "./lab.css";
import pkg from "thoth-flow/package.json";
import {
  describeEnvironment,
  GROUPS,
  QUICK,
  refreshRateOf,
  runScenarios,
  SCENARIOS,
  summarize,
  toMarkdown,
  type LabReport,
  type RunOptions,
  type ScenarioResult,
} from "@examples/shared/lab";

declare global {
  interface Window {
    /** For `pnpm bench` and console use: runs scenarios by id and resolves with the report. */
    thothLab?: {
      scenarios: typeof SCENARIOS;
      quick: readonly string[];
      run(ids: readonly string[], options?: RunOptions): Promise<LabReport>;
    };
    thothLabMarkdown?: (report: LabReport) => string;
  }
}

const WIDTH = 1280;
const HEIGHT = 720;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $<HTMLDivElement>("stage");
const status = $<HTMLParagraphElement>("status");
const table = $<HTMLTableElement>("table");
const list = $<HTMLDivElement>("scenarios");
let report: LabReport | null = null;
let stopping = false;

// Scenario checkboxes, one fieldset per group.
for (const g of GROUPS) {
  const set = document.createElement("fieldset");
  set.innerHTML = `<legend>${g.title}</legend>`;
  for (const s of SCENARIOS.filter((x) => x.group === g.group)) {
    const label = document.createElement("label");
    label.innerHTML = `<input type="checkbox" value="${s.id}" ${QUICK.includes(s.id) ? "checked" : ""}/> ${s.size.toLocaleString("en-US")} · ${s.renderer === "webgl2" ? "WebGL2" : "Canvas 2D"}`;
    set.append(label);
  }
  list.append(set);
}
const boxes = () => [...list.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
  b.onclick = () => {
    const preset = b.dataset.preset;
    for (const box of boxes()) box.checked = preset === "all" || (preset === "quick" && QUICK.includes(box.value));
  };
}

function render(results: readonly ScenarioResult[], hz: number | null) {
  const rows = summarize(results, hz);
  table.innerHTML =
    "<thead><tr><th>Scenario</th><th>Renderer</th><th>Nodes</th><th>Edges</th><th>Phase</th><th>FPS</th><th>Engine ms p50 / p95 / p99</th><th>CPU</th><th>Draw calls</th><th>First frame</th><th>Update</th><th>Heap MB</th><th>Note</th></tr></thead>" +
    "<tbody>" +
    rows
      .map(
        (r) =>
          `<tr><td>${r.label}</td><td>${r.renderer}</td><td>${r.nodes.toLocaleString("en-US")}</td><td>${r.edges.toLocaleString("en-US")}</td><td>${r.phase}</td><td>${r.fps}${r.fpsCapped ? " (max)" : ""}</td><td>${r.p50} / ${r.p95} / ${r.p99}</td><td>${r.cpu}</td><td>${r.drawCalls.toLocaleString("en-US")}</td><td>${r.initialRenderMs} ms</td><td>${r.updateMs} ms</td><td>${r.memoryMB}</td><td>${r.note}</td></tr>`,
      )
      .join("") +
    "</tbody>";
}

async function run(ids: readonly string[], options: RunOptions = {}): Promise<LabReport> {
  const frames = options.frames ?? Number($<HTMLSelectElement>("frames").value);
  const scenarios = SCENARIOS.filter((s) => ids.includes(s.id));
  const environment = await describeEnvironment(WIDTH, HEIGHT, pkg.version);
  if (environment.throttled) status.textContent = "Animation frames are throttled: keep this tab and window in front, or the numbers mean little.";
  stopping = false;
  const resultsSoFar: ScenarioResult[] = [];
  const results = await runScenarios(stage, scenarios, {
    ...options,
    frames,
    width: WIDTH,
    height: HEIGHT,
    cancelled: () => stopping,
    onProgress: (done, total, current) => {
      status.textContent = `${done} / ${total} done · last: ${current.label} (${current.renderer})`;
      resultsSoFar.push(current);
      render(resultsSoFar, environment.refreshHz ?? null);
      options.onProgress?.(done, total, current);
    },
  });
  // The frame timing of the whole run is a steadier refresh-rate reading than the second before it.
  environment.refreshHz = refreshRateOf({ environment: { ...environment, refreshHz: undefined }, results }) ?? environment.refreshHz;
  report = { environment, frames, results };
  render(results, environment.refreshHz ?? null);
  $<HTMLButtonElement>("json").disabled = false;
  $<HTMLButtonElement>("markdown").disabled = false;
  status.textContent = `Done: ${results.length} scenarios${environment.throttled ? " (throttled run)" : ""}.${environment.refreshHz ? ` Screen: ${environment.refreshHz} Hz, so FPS stops there; "max" marks runs that kept up with every frame.` : ""}`;
  return report;
}

window.thothLab = { scenarios: SCENARIOS, quick: QUICK, run };
window.thothLabMarkdown = toMarkdown;

$<HTMLButtonElement>("run").onclick = async () => {
  const ids = boxes().filter((b) => b.checked).map((b) => b.value);
  if (ids.length === 0) return;
  $<HTMLButtonElement>("run").disabled = true;
  $<HTMLButtonElement>("stop").disabled = false;
  try {
    await run(ids);
  } finally {
    $<HTMLButtonElement>("run").disabled = false;
    $<HTMLButtonElement>("stop").disabled = true;
  }
};
$<HTMLButtonElement>("stop").onclick = () => {
  stopping = true;
  status.textContent = "Stopping after the current scenario…";
};
$<HTMLButtonElement>("json").onclick = () => {
  if (!report) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `thoth-flow-${pkg.version}-lab.json` });
  a.click();
  URL.revokeObjectURL(url);
};
$<HTMLButtonElement>("markdown").onclick = async () => {
  if (!report) return;
  await navigator.clipboard.writeText(toMarkdown(report));
  status.textContent = "Markdown copied.";
};
