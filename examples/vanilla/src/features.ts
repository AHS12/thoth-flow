/**
 * The drawing features of 0.4.2, one board each, with `mount()` or (`&element`) the
 * `<thoth-flow>` element, on either renderer.
 */
import "@examples/shared/demo.css";
import "thoth-flow/element";
import { applyEdgeChanges, applyNodeChanges, mount, type EdgeChange, type EdgeControlDrag, type FlowEdge, type FlowInstance, type FlowNode, type FlowOptions, type FrameStats, type NodeChange } from "thoth-flow";
import type { ThothFlowElement } from "thoth-flow/element";
import { counters, featureById, featureFromUrl, FEATURES, featureUrl } from "@examples/shared/features";

const params = new URLSearchParams(location.search);
const { board, renderer } = featureFromUrl() ?? { board: featureById(null), renderer: "webgl2" as const };
const asElement = params.has("element");
const area = document.getElementById("area")!;
const message = document.getElementById("message")!;

const graph = board.build();
let nodes: FlowNode[] = graph.nodes;
let edges: FlowEdge[] = graph.edges;
let set: (options: Partial<FlowOptions>) => void;
let flow: FlowInstance;

const onNodesChange = (changes: NodeChange[]) => set({ nodes: (nodes = applyNodeChanges(changes, nodes)) });
const onEdgesChange = (changes: EdgeChange[]) => set({ edges: (edges = applyEdgeChanges(changes, edges)) });
const onEdgeControlDrag = (drag: EdgeControlDrag) => {
  if (board.onEdgeControlDrag) set({ edges: (edges = board.onEdgeControlDrag(drag, edges)) });
  message.textContent = `${drag.controlId} (index ${drag.index}) at ${Math.round(drag.x)}, ${Math.round(drag.y)}`;
};
const onError = (error: Error) => {
  message.textContent = error.name === "ImageError" ? error.message : `The canvas could not start: ${error.message}`;
};
let last = 0;
const onFrame = (s: FrameStats) => {
  const now = performance.now();
  if (now - last < 250) return;
  last = now;
  document.getElementById("stats")!.textContent = `${s.visibleNodes} nodes · ${s.drawCalls} draw call${s.drawCalls === 1 ? "" : "s"} · ${s.frameMs.toFixed(1)} ms`;
};

const options = {
  nodes,
  edges,
  nodeTypes: board.nodeTypes,
  edgeTypes: board.edgeTypes,
  edgeSpacing: board.spacings?.[0]?.value,
  background: { gap: 20, size: 1.5, color: "#cbd5e1" },
  renderer,
  maxZoom: 12,
  edgesReconnectable: board.id === "routes",
};

if (asElement) {
  const element = document.createElement("thoth-flow") as ThothFlowElement;
  element.style.cssText = "position:absolute;inset:0";
  Object.assign(element, options);
  const on = <T>(name: string, run: (detail: T) => void) => element.addEventListener(name, (event) => run((event as CustomEvent<T>).detail));
  on<{ changes: NodeChange[] }>("nodes-change", (d) => onNodesChange(d.changes));
  on<{ changes: EdgeChange[] }>("edges-change", (d) => onEdgesChange(d.changes));
  on<{ drag: EdgeControlDrag }>("edge-control-drag", (d) => onEdgeControlDrag(d.drag));
  on<{ error: Error }>("error", (d) => onError(d.error));
  on<{ stats: FrameStats }>("frame", (d) => onFrame(d.stats));
  on<{ instance: FlowInstance }>("init", (d) => expose(d.instance));
  set = (next) => Object.assign(element, next);
  area.append(element);
} else {
  set = (next) => handle.update(next);
  const handle = mount(area, { ...options, onNodesChange, onEdgesChange, onEdgeControlDrag, onError, onFrame, onInit: (instance) => expose(instance) });
}

function expose(instance: FlowInstance) {
  flow = instance;
  Object.assign(window, { thothFlow: instance, thothCounters: counters, thothEdges: () => edges });
}

document.getElementById("hint")!.textContent = board.hint;

const link = (label: string, href: string, pressed: boolean) => {
  const button = document.createElement("button");
  button.textContent = label;
  button.setAttribute("aria-pressed", String(pressed));
  button.onclick = () => (location.search = href + (asElement ? "&element" : ""));
  return button;
};
document.getElementById("boards")!.append(...FEATURES.flatMap((f) => [link(f.label, featureUrl(f.id, renderer), f === board), " "]));
document.getElementById("renderers")!.append(...(["webgl2", "canvas2d"] as const).flatMap((r) => [link(r === "webgl2" ? "WebGL2" : "Canvas 2D", featureUrl(board.id, r), r === renderer), " "]));

const spacingBar = document.getElementById("options")!;
for (const spacing of board.spacings ?? []) {
  const button = document.createElement("button");
  button.textContent = spacing.label;
  button.setAttribute("aria-pressed", String(spacing === board.spacings?.[0]));
  button.onclick = () => {
    for (const b of spacingBar.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === button));
    set({ edgeSpacing: spacing.value });
  };
  spacingBar.append(button, " ");
}

/** Opens an export in a new tab. */
async function show(make: () => Blob | Promise<Blob>) {
  await flow.loadImages();
  open(URL.createObjectURL(await make()));
}
document.getElementById("png")!.onclick = () => show(async () => (await fetch(flow.toPng({ scale: 2, backgroundColor: "#ffffff" }))).blob());
document.getElementById("svg")!.onclick = () => show(() => new Blob([flow.toSvg({ backgroundColor: "#ffffff" })], { type: "image/svg+xml" }));
