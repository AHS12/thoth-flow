/** Turns display lists and edge polylines into SVG markup (vector export). */
import { fontMetrics } from "./atlas";
import { type Cmd, type ImageCmd } from "./display-list";
import { fitImage } from "./images";
import type { ImageStore, ReadyImage } from "./images";
import { MITER_LIMIT, pathData } from "./svg-path";
import { type ImageSource, type RGBA } from "./types";

const n = (value: number) => (Math.round(value * 100) / 100).toString();

function rgb(color: RGBA): string {
  const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgb(${c(color[0])},${c(color[1])},${c(color[2])})`;
}

function paint(attribute: "fill" | "stroke", color: RGBA): string {
  if (color[3] <= 0) return `${attribute}="none"`;
  const opacity = color[3] < 1 ? ` ${attribute}-opacity="${n(color[3])}"` : "";
  return `${attribute}="${rgb(color)}"${opacity}`;
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Path for a rectangle with per-corner radii [topLeft, topRight, bottomRight, bottomLeft]. */
function roundedRectPath(x: number, y: number, w: number, h: number, r: readonly [number, number, number, number]): string {
  const fit = Math.min(
    1,
    w / Math.max(r[0] + r[1], 1e-6),
    w / Math.max(r[3] + r[2], 1e-6),
    h / Math.max(r[0] + r[3], 1e-6),
    h / Math.max(r[1] + r[2], 1e-6),
  );
  const [tl, tr, br, bl] = [r[0] * fit, r[1] * fit, r[2] * fit, r[3] * fit];
  return (
    `M${n(x + tl)} ${n(y)}H${n(x + w - tr)}` + (tr ? `A${n(tr)} ${n(tr)} 0 0 1 ${n(x + w)} ${n(y + tr)}` : "") +
    `V${n(y + h - br)}` + (br ? `A${n(br)} ${n(br)} 0 0 1 ${n(x + w - br)} ${n(y + h)}` : "") +
    `H${n(x + bl)}` + (bl ? `A${n(bl)} ${n(bl)} 0 0 1 ${n(x)} ${n(y + h - bl)}` : "") +
    `V${n(y + tl)}` + (tl ? `A${n(tl)} ${n(tl)} 0 0 1 ${n(x + tl)} ${n(y)}` : "") + "Z"
  );
}

/** Short, stable name for a piece of content: two exports inlined in one page only share an id for the same thing. */
function hash(text: string): string {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

const FIT = { fill: "none", contain: "xMidYMid meet", cover: "xMidYMid slice" } as const;

/** Pictures and clip shapes of one exported file. Each is written once, however many nodes use it. */
export class SvgDefs {
  private parts = new Map<string, string>();
  private pictures = new Map<ImageSource, { id: string; image: ReadyImage }>();

  constructor(private readonly images: Pick<ImageStore, "get" | "hasFailed">) {}

  markup(): string {
    return this.parts.size ? `<defs>${[...this.parts.values()].join("")}</defs>` : "";
  }

  clip(path: string): string {
    const id = `tf-clip-${hash(path)}`;
    this.parts.set(id, `<clipPath id="${id}"><path d="${path}"/></clipPath>`);
    return id;
  }

  /** The id of a loaded picture, embedded so the file stands on its own. Null when it is not loaded. */
  picture(src: ImageSource): { id: string; image: ReadyImage } | null {
    const known = this.pictures.get(src);
    if (known) return known;
    const image = this.images.get(src);
    if (!image) return null;
    const href = embed(src, image);
    const id = `tf-img-${hash(href)}`;
    this.parts.set(id, `<image id="${id}" width="${image.width}" height="${image.height}" preserveAspectRatio="none" href="${escapeXml(href)}"/>`);
    const made = { id, image };
    this.pictures.set(src, made);
    return made;
  }

  /** An address to point at while a picture is still loading. */
  link(src: ImageSource): string | null {
    if (this.images.hasFailed(src)) return null;
    if (typeof src === "string") return src;
    return "src" in src && src.src ? src.src : null;
  }
}

function embed(src: ImageSource, image: ReadyImage): string {
  const address = typeof src === "string" ? src : "src" in src ? src.src : "";
  // Data addresses go in as they are, which also keeps vector pictures sharp.
  if (address.startsWith("data:")) return address;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d")?.drawImage(image.bitmap, 0, 0);
  return /\.jpe?g(?:[?#]|$)/i.test(address) ? canvas.toDataURL("image/jpeg", 0.92) : canvas.toDataURL("image/png");
}

function imageToSvg(c: ImageCmd, ox: number, oy: number, defs: SvgDefs): string {
  const x = ox + c.x;
  const y = oy + c.y;
  const box = roundedRectPath(x, y, c.w, c.h, c.r);
  const found = defs.picture(c.src);
  const opacity = c.opacity < 1 ? ` opacity="${n(c.opacity)}"` : "";
  let body: string;
  let under = "";
  let spills = c.fit === "cover";
  if (found) {
    const { width, height } = found.image;
    const at = fitImage(c.fit, x, y, c.w, c.h, width, height);
    body = `<use href="#${found.id}" transform="translate(${n(at.x)} ${n(at.y)}) scale(${at.w / width} ${at.h / height})"${opacity}/>`;
  } else {
    if (c.placeholder) under = `<path d="${box}" ${paint("fill", c.placeholder)}${opacity}/>`;
    const href = defs.link(c.src);
    if (href === null) return under;
    spills = false;
    body = `<image href="${escapeXml(href)}" x="${n(x)}" y="${n(y)}" width="${n(c.w)}" height="${n(c.h)}" preserveAspectRatio="${FIT[c.fit]}"${opacity}/>`;
  }
  const clipped = spills || c.r.some((r) => r > 0);
  return under + (clipped ? `<g clip-path="url(#${defs.clip(box)})">${body}</g>` : body);
}

/** Markup for one display list, placed at (ox, oy). Shadows are omitted to keep the file light. */
export function commandsToSvg(list: readonly Cmd[], ox: number, oy: number, defs?: SvgDefs): string {
  let out = "";
  for (const c of list) {
    if (c.k === 0) {
      // The GPU draws strokes inside the box; SVG centres them on the outline.
      const inset = c.sw / 2;
      const r = c.r.map((v) => Math.max(0, v - inset)) as unknown as [number, number, number, number];
      const path = roundedRectPath(ox + c.x + inset, oy + c.y + inset, Math.max(0, c.w - c.sw), Math.max(0, c.h - c.sw), r);
      const stroke = c.sw > 0 ? ` ${paint("stroke", c.stroke)} stroke-width="${n(c.sw)}"${c.dash > 0 ? ` stroke-dasharray="${n(c.dash)} ${n(c.dash * 0.6)}"` : ""}` : "";
      out += `<path d="${path}" ${paint("fill", c.fill)}${stroke}/>`;
    } else if (c.k === 1) {
      const metrics = fontMetrics(c.font);
      const baseline = oy + c.y + (metrics.ascent - metrics.descent) / 2;
      out +=
        `<text x="${n(ox + c.x)}" y="${n(baseline)}" font-family="${escapeXml(c.font.family)}" font-size="${n(c.font.size)}"` +
        ` font-weight="${c.font.weight ?? 400}" ${paint("fill", c.color)} xml:space="preserve">${escapeXml(c.str)}</text>`;
    } else if (c.k === 4) {
      const scale = c.size / c.icon.viewBox;
      out +=
        `<g transform="translate(${n(ox + c.x)} ${n(oy + c.y)}) scale(${n(scale)})" fill="none" ${paint("stroke", c.color)}` +
        ` stroke-width="${n(c.icon.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round">` +
        c.icon.paths.map((d) => `<path d="${d}"/>`).join("") +
        "</g>";
    } else if (c.k === 5) {
      const d = pathData(c.shape, c.sx, c.sy, ox + c.x, oy + c.y);
      const fill = c.fill ? `${paint("fill", c.fill)}${c.rule === "evenodd" ? ` fill-rule="evenodd"` : ""}` : `fill="none"`;
      const stroke =
        c.stroke && c.sw > 0
          ? ` ${paint("stroke", c.stroke)} stroke-width="${n(c.sw)}" stroke-linejoin="${c.join}" stroke-linecap="${c.cap}"` +
            (c.join === "miter" ? ` stroke-miterlimit="${MITER_LIMIT}"` : "") +
            (c.dash ? ` stroke-dasharray="${n(c.dash[0])} ${n(c.dash[1])}"` : "")
          : "";
      out += `<path d="${d}" ${fill}${stroke}/>`;
    } else if (c.k === 6 && defs) {
      out += imageToSvg(c, ox, oy, defs);
    }
  }
  return out;
}

export function polylineToSvg(points: Float32Array, color: RGBA, width: number, dasharray?: readonly [number, number]): string {
  let d = "";
  for (let i = 0; i < points.length; i += 2) d += `${i === 0 ? "M" : "L"}${n(points[i] as number)} ${n(points[i + 1] as number)}`;
  // Round caps would lengthen every dash by the stroke width; dashed paths keep butt caps like the canvas.
  const stroke = dasharray ? ` stroke-dasharray="${n(dasharray[0])} ${n(dasharray[1])}" stroke-linejoin="round"` : ` stroke-linecap="round" stroke-linejoin="round"`;
  return `<path d="${d}" fill="none" ${paint("stroke", color)} stroke-width="${n(width)}"${stroke}/>`;
}

export function triangleToSvg(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, color: RGBA): string {
  return `<path d="M${n(ax)} ${n(ay)}L${n(bx)} ${n(by)}L${n(cx)} ${n(cy)}Z" ${paint("fill", color)}/>`;
}
