/** Org chart: people cards in a top-down tree; teams of individual contributors stack under their lead. */
import { parseColor, type EdgeRenderer, type FlowEdge, type FlowNode, type FontSpec, type NodeRenderer, type RGBA } from "thoth-flow";
import { perTheme, random, SANS } from "../theme";
import type { Scene } from "./types";

interface PersonData extends Record<string, unknown> {
  name: string;
  role: string;
  initials: string;
  color: string;
}
type PersonNode = FlowNode & { type: "person"; data: PersonData };

const WIDTH = 210;
const HEIGHT = 60;
const AVATAR = 36;
const GAP_X = 30;
const LEVEL = 130;
const STACK_STEP = HEIGHT + 16;
const STACK_INDENT = 28;
const name: FontSpec = { family: SANS, size: 13, weight: 600 };
const role: FontSpec = { family: SANS, size: 11 };
const initials: FontSpec = { family: SANS, size: 13, weight: 700 };
const WHITE: RGBA = [1, 1, 1, 1];

const renderers = perTheme((t) => {
  const person: NodeRenderer<PersonNode> = {
    measure: () => ({ width: WIDTH, height: HEIGHT }),
    draw(node, p, state) {
      const color = parseColor(node.data.color);
      p.shadow(0, 0, WIDTH, HEIGHT, { color: t.shadow, blur: 8, offsetY: 2, radius: 10 });
      p.rect(0, 0, WIDTH, HEIGHT, { fill: t.card, stroke: state.selected ? color : t.border, strokeWidth: state.selected ? 2 : 1, radius: 10 });
      p.rect(0, 10, 3, HEIGHT - 20, { fill: color, radius: 1.5 });
      const ay = (HEIGHT - AVATAR) / 2;
      p.rect(14, ay, AVATAR, AVATAR, { fill: color, radius: AVATAR / 2 });
      p.text(node.data.initials, 14 + AVATAR / 2, HEIGHT / 2, { font: initials, color: WHITE, align: "center", background: color });
      p.text(node.data.name, 62, 23, { font: name, color: t.text, maxWidth: WIDTH - 74, background: t.card });
      p.text(node.data.role, 62, 40, { font: role, color: t.muted, maxWidth: WIDTH - 74, background: t.card });
    },
    lodColor: (node) => parseColor(node.data.color),
    // "stack" edges leave from the lead's lower-left and enter a stacked report from the left.
    handle: (_node, id, kind) => {
      if (kind === "source") return id === "stack" ? { x: STACK_INDENT / 2 + 4, y: HEIGHT, side: "bottom" } : { x: WIDTH / 2, y: HEIGHT, side: "bottom" };
      return id === "stack" ? { x: 0, y: HEIGHT / 2, side: "left" } : { x: WIDTH / 2, y: 0, side: "top" };
    },
  };
  const edge: EdgeRenderer<FlowEdge> = {
    style: (_e, state) => (state.selected ? { color: t.edgeSelected, width: 2 } : { color: t.edge, width: 1.5 }),
    borderRadius: 10,
  };
  return { nodeTypes: { person }, edgeTypes: { default: edge } };
});

const FIRST = ["Ava", "Noah", "Mia", "Liam", "Zara", "Omar", "Ivy", "Leo", "Nadia", "Kai", "Sofia", "Arjun", "Elena", "Yusuf", "Hana", "Mateo"];
const LAST = ["Rahman", "Chen", "Okafor", "Silva", "Novak", "Haddad", "Kim", "Moreau", "Iyer", "Berg", "Costa", "Tanaka"];
const ROLES = [
  ["Chief Executive Officer"],
  ["VP Engineering", "VP Product", "VP Design", "VP Sales", "VP Operations", "VP Marketing"],
  ["Director", "Head of Platform", "Head of Growth", "Head of Research"],
  ["Engineering Manager", "Product Manager", "Design Lead", "Account Lead"],
  ["Senior Engineer", "Engineer", "Designer", "Analyst", "Account Executive", "Researcher"],
];
const COLORS = ["#5847e8", "#2563eb", "#0891b2", "#16a34a", "#ea580c", "#db2777"];

interface Person {
  id: string;
  depth: number;
  children: Person[];
}

function createOrg(count: number): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const rand = random(11);
  // Breadth-first tree, so every level fills before the next one starts.
  const root: Person = { id: "o0", depth: 0, children: [] };
  const all: Person[] = [root];
  // Level by level. The last level is usually only partly filled, so its people are handed out
  // round-robin across the managers above; otherwise the first few teams would get all of them.
  let level: Person[] = [root];
  while (all.length < count && level.length > 0) {
    const wants = level.map((p) => (p.depth === 0 ? 5 : 2 + Math.floor(rand() * 4)));
    let left = Math.min(count - all.length, wants.reduce((a, b) => a + b, 0));
    while (left > 0) {
      level.forEach((parent, i) => {
        if (left === 0 || parent.children.length >= (wants[i] ?? 0)) return;
        parent.children.push({ id: "", depth: parent.depth + 1, children: [] });
        left--;
      });
    }
    const next: Person[] = [];
    for (const parent of level) {
      for (const child of parent.children) {
        child.id = `o${all.length}`;
        all.push(child);
        next.push(child);
      }
    }
    level = next;
  }

  const nodes: PersonNode[] = [];
  const edges: FlowEdge[] = [];
  const place = (person: Person, x: number, y: number, branch: number) => {
    const roles = ROLES[Math.min(person.depth, ROLES.length - 1)] ?? ["Engineer"];
    const first = FIRST[Math.floor(rand() * FIRST.length)] ?? "Ava";
    const last = LAST[Math.floor(rand() * LAST.length)] ?? "Chen";
    nodes.push({
      id: person.id,
      type: "person",
      position: { x, y },
      data: {
        name: `${first} ${last}`,
        role: roles[Math.floor(rand() * roles.length)] ?? "Engineer",
        initials: `${first[0]}${last[0]}`,
        color: person.depth === 0 ? (COLORS[0] ?? "#5847e8") : (COLORS[branch % COLORS.length] ?? "#2563eb"),
      },
    });
  };

  // Above depth `fold` the chart is a normal tree. From `fold` down, each subtree becomes one
  // column: its head, then every descendant as an indented list. Picking `fold` from the size keeps
  // a 10,000-person chart roughly as wide as it is tall, instead of hundreds of thousands of units wide.
  const size = new Map<Person, number>();
  const sizeOf = (p: Person): number => {
    const value = 1 + p.children.reduce((sum, c) => sum + sizeOf(c), 0);
    size.set(p, value);
    return value;
  };
  sizeOf(root);
  const maxDepth = all.reduce((m, p) => Math.max(m, p.depth), 0);
  // Try every fold depth and keep the one whose bounding box is closest to a 16:9 canvas.
  let fold = Math.max(1, maxDepth - 1);
  let best = Infinity;
  for (let f = 1; f <= Math.max(1, maxDepth - 1); f++) {
    const heads = all.filter((p) => p.depth === f);
    const columns = heads.length + all.filter((p) => p.depth < f && p.children.length === 0).length;
    const rows = heads.reduce((m, p) => Math.max(m, size.get(p) ?? 1), 1);
    const width = columns * (WIDTH + GAP_X);
    const height = f * LEVEL + rows * STACK_STEP;
    const score = Math.abs(Math.log(width / height / 1.8));
    if (score < best) {
      best = score;
      fold = f;
    }
  }

  const slots = new Map<Person, number>();
  const measure = (p: Person): number => {
    const value = p.depth >= fold || p.children.length === 0 ? 1 : p.children.reduce((sum, c) => sum + measure(c), 0);
    slots.set(p, value);
    return value;
  };
  measure(root);

  const layout = (p: Person, left: number, branch: number) => {
    const width = (slots.get(p) ?? 1) * (WIDTH + GAP_X);
    const x = left + (width - WIDTH - GAP_X) / 2;
    const y = p.depth * LEVEL;
    place(p, x, y, branch);
    if (p.depth >= fold) {
      let row = 0;
      const list = (parent: Person) => {
        for (const c of parent.children) {
          row++;
          place(c, x + (c.depth - p.depth) * STACK_INDENT, y + LEVEL - 20 + (row - 1) * STACK_STEP, branch);
          edges.push({ id: `${parent.id}-${c.id}`, source: parent.id, target: c.id, sourceHandle: "stack", targetHandle: "stack" });
          list(c);
        }
      };
      list(p);
      return;
    }
    let cursor = left;
    p.children.forEach((c, i) => {
      layout(c, cursor, p.depth === 0 ? i + 1 : branch);
      edges.push({ id: `${p.id}-${c.id}`, source: p.id, target: c.id });
      cursor += (slots.get(c) ?? 1) * (WIDTH + GAP_X);
    });
  };
  layout(root, 0, 0);
  return { nodes, edges };
}

export const orgScene: Scene = {
  id: "org",
  label: "Org chart",
  blurb: "A company tree with avatars and roles; teams stack under their lead so even 10,000 people stay readable.",
  sizes: [26, 1000, 5000, 10000],
  build: createOrg,
  renderers,
};
