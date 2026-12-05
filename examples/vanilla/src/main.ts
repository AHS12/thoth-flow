import "@examples/shared/demo.css";
import { addEdge, applyEdgeChanges, applyNodeChanges } from "thoth-flow";
import "thoth-flow/element";
import { createGraph, edgeTypes, nodeTypes, SIZES } from "@examples/shared";

const flow = document.querySelector("thoth-flow")!;
const sizes = document.getElementById("sizes")!;
const stats = document.getElementById("stats")!;
const badge = document.getElementById("badge")!;

function placeBadge() {
  const first = flow.nodes[0];
  if (first) badge.style.transform = `translate(${first.position.x}px, ${first.position.y - 24}px)`;
}

function load(count: number) {
  const graph = createGraph(count);
  flow.setOptions({ nodes: graph.nodes, edges: graph.edges });
  placeBadge();
  for (const button of sizes.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.size === String(count)));
  requestAnimationFrame(() => flow.instance?.fitView());
}

for (const n of SIZES) {
  const button = document.createElement("button");
  button.dataset.size = String(n);
  button.textContent = `${n.toLocaleString()} nodes`;
  button.onclick = () => load(n);
  sizes.append(button, " ");
}
document.getElementById("fit")!.onclick = () => flow.instance?.fitView({ duration: 300 });

flow.setOptions({ nodeTypes, edgeTypes, background: { gap: 20, size: 1.5, color: "#cbd5e1" }, minimap: true });
load(SIZES[0]);

flow.addEventListener("nodes-change", (e) => {
  flow.nodes = applyNodeChanges(e.detail.changes, flow.nodes);
  placeBadge();
});
flow.addEventListener("edges-change", (e) => {
  flow.edges = applyEdgeChanges(e.detail.changes, flow.edges);
});
flow.addEventListener("connect", (e) => {
  flow.edges = addEdge(e.detail.connection, flow.edges);
});
let lastStats = 0;
flow.addEventListener("frame", (e) => {
  const now = performance.now();
  if (now - lastStats < 250) return;
  lastStats = now;
  const s = e.detail.stats;
  stats.textContent = `${s.visibleNodes.toLocaleString()} / ${s.totalNodes.toLocaleString()} nodes · ${s.frameMs.toFixed(1)} ms`;
});
flow.addEventListener("error", (e) => {
  flow.replaceWith(Object.assign(document.createElement("p"), { className: "fallback", textContent: `The GPU canvas could not start: ${e.detail.error.message}` }));
});
