/** Painter pictures: every format and fit, shared sources, placeholders, and stacking. */
import type { FlowNode, ImageStyle, NodeRenderers } from "thoth-flow";
import { cardTypes, FAMILY, hex, INDIGO, INK, MUTED, plainEdges, SMALL, title, WHITE, type NodeOf } from "./common";
import type { FeatureBoard } from ".";

/** A test picture with a border and a cross, so a wrong crop or a lost edge shows at once. */
function picture(type: string, width: number, height: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const sky = ctx.createLinearGradient(0, 0, width, height);
  sky.addColorStop(0, "#38bdf8");
  sky.addColorStop(1, "#6366f1");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#fde047";
  ctx.beginPath();
  ctx.arc(width * 0.75, height * 0.3, height * 0.14, 0, 7);
  ctx.fill();
  ctx.fillStyle = "#16a34a";
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(width * 0.35, height * 0.4);
  ctx.lineTo(width * 0.6, height * 0.75);
  ctx.lineTo(width * 0.75, height * 0.55);
  ctx.lineTo(width, height);
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = height * 0.05;
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, width - ctx.lineWidth, height - ctx.lineWidth);
  ctx.fillStyle = "#fff";
  ctx.font = `700 ${height * 0.2}px ${FAMILY}`;
  ctx.fillText(type.replace("image/", "").toUpperCase(), width * 0.08, height * 0.28);
  return canvas.toDataURL(type, 0.92);
}

const LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" width="120" height="80"><rect x="2" y="2" width="116" height="76" rx="14" fill="#0f172a"/><path d="M24 56L44 24 64 56M72 24H98M85 24V56" fill="none" stroke="#a5b4fc" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>')}`;

interface PictureData extends Record<string, unknown> {
  src: string;
  label: string;
  style?: ImageStyle;
}
type PictureNode = NodeOf<PictureData>;

const nodeTypes: NodeRenderers = {
  ...cardTypes,
  picture: {
    measure: (n: PictureNode) => ({ width: n.width ?? 120, height: n.height ?? 120 }),
    draw(n: PictureNode, p, { selected }) {
      const w = n.width ?? 120;
      const h = n.height ?? 120;
      p.rect(0, 0, w, h, { fill: WHITE, stroke: selected ? INDIGO : hex("#cbd5e1"), radius: 12 });
      p.image(n.data.src, 8, 8, w - 16, h - 36, { radius: 8, placeholder: hex("#e2e8f0"), ...n.data.style });
      p.text(n.data.label, w / 2, h - 14, { font: SMALL, color: MUTED, align: "center", maxWidth: w - 12, background: WHITE });
    },
  },
  avatar: {
    measure: () => ({ width: 44, height: 44 }),
    draw(n: PictureNode, p) {
      p.image(n.data.src, 0, 0, 44, 44, { fit: "cover", radius: 22, placeholder: hex("#e2e8f0") });
    },
  },
  block: {
    measure: () => ({ width: 90, height: 60 }),
    draw(n: NodeOf<{ label: string }>, p) {
      p.rect(0, 0, 90, 60, { fill: hex("#f59e0b"), radius: 8 });
      p.text(n.data.label, 45, 30, { font: { family: FAMILY, size: 13, weight: 700 }, color: INK, align: "center" });
    },
  },
};

export const imagesBoard: FeatureBoard = {
  id: "images",
  label: "Images",
  hint: "painter.image(): 100 avatars share one texture; the last picture does not exist and keeps its placeholder",
  nodeTypes,
  edgeTypes: plainEdges,
  build() {
    const png = picture("image/png", 480, 300);
    const jpeg = picture("image/jpeg", 480, 300);
    const webp = picture("image/webp", 300, 480);
    const sources = [["PNG", png], ["JPEG", jpeg], ["WebP", webp], ["SVG", LOGO]] as const;
    const fits = ["fill", "contain", "cover"] as const;
    const nodes: FlowNode[] = [title("t1", 0, -40, "Each format with each fit")];
    sources.forEach(([name, src], column) =>
      fits.forEach((fit, row) => nodes.push({ id: `${name}-${fit}`, type: "picture", position: { x: column * 140, y: row * 140 }, data: { src, label: `${name} · ${fit}`, style: { fit } } } as PictureNode)),
    );
    nodes.push(title("t2", 620, -40, "100 nodes, one picture"));
    for (let i = 0; i < 100; i++) nodes.push({ id: `a${i}`, type: "avatar", position: { x: 620 + (i % 10) * 50, y: Math.floor(i / 10) * 50 }, data: { src: jpeg, label: "" } } as PictureNode);
    nodes.push(title("t3", 0, 450, "Radius, opacity, a missing file, and stacking by zIndex"));
    const more: [string, string, ImageStyle][] = [
      ["corners", png, { fit: "cover", radius: [40, 0, 40, 0] }],
      ["opacity 0.4", png, { fit: "cover", opacity: 0.4 }],
      ["missing", "./no-such-picture.png", { placeholder: hex("#fecaca") }],
    ];
    more.forEach(([label, src, style], i) => nodes.push({ id: label, type: "picture", position: { x: i * 140, y: 490 }, data: { src, label, style } } as PictureNode));
    nodes.push({ id: "below", type: "block", position: { x: 590, y: 520 }, zIndex: 1, data: { label: "below" } });
    nodes.push({ id: "middle", type: "picture", width: 220, height: 130, position: { x: 620, y: 540 }, zIndex: 2, data: { src: png, label: "zIndex 2", style: { fit: "cover" } } } as PictureNode);
    nodes.push({ id: "above", type: "block", position: { x: 790, y: 560 }, zIndex: 3, data: { label: "above" } });
    nodes.push({ id: "end", type: "block", position: { x: 1000, y: 560 }, zIndex: 3, data: { label: "edge" } });
    return {
      nodes,
      edges: [
        { id: "under", source: "below", target: "end" },
        { id: "over", source: "opacity 0.4", target: "end", zIndex: 1 },
      ],
    };
  },
};
