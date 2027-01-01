/**
 * Pictures for the painter's `image()`.
 *
 * One entry per source, shared by everything that draws it. An entry loads once,
 * becomes a bitmap that is safe to export, and is dropped when nothing draws it any
 * more. The WebGL2 batch keeps one mipmapped texture per entry; Canvas 2D draws from a
 * chain of halved copies, so a large picture does not shimmer when it is small.
 */
import type { ImageSource } from "./types";

/** Passed to `onError` when a picture cannot be shown. The canvas itself keeps working. */
export class ImageError extends Error {
  constructor(
    message: string,
    /** The source that was given to `painter.image()`. */
    readonly source: ImageSource,
  ) {
    super(message);
    this.name = "ImageError";
  }
}

export interface ReadyImage {
  bitmap: HTMLImageElement | ImageBitmap | HTMLCanvasElement;
  width: number;
  height: number;
  /** Halved copies for Canvas 2D, made when first needed; [0] is the bitmap itself. */
  mips: (HTMLImageElement | ImageBitmap | HTMLCanvasElement)[];
}

interface Entry {
  ready: ReadyImage | null;
  failed: boolean;
}

/** Larger pictures are scaled down once: no node needs more, and every device has textures this size. */
const MAX_SIZE = 4096;
/** Vector pictures are rasterised with their longer side in this range. */
const SVG_MIN = 1024;
const SVG_MAX = 2048;

const NO_CORS = "the image comes from another site that does not allow it to be read (no CORS headers)";

const isSvg = (src: string) => /^data:image\/svg\+xml/i.test(src) || /\.svg(?:[?#]|$)/i.test(src);

function toCanvas(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** True when drawing the picture would make a canvas unreadable (another site's image without CORS). */
function taints(source: CanvasImageSource): boolean {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  try {
    ctx.drawImage(source, 0, 0, 1, 1);
    ctx.getImageData(0, 0, 1, 1);
    return false;
  } catch {
    return true;
  }
}

/** Checks a loaded picture and brings it to a size worth keeping. */
function prepare(source: HTMLImageElement | ImageBitmap | HTMLCanvasElement, svg: boolean): ReadyImage {
  const natural = "naturalWidth" in source;
  let width = natural ? source.naturalWidth : source.width;
  let height = natural ? source.naturalHeight : source.height;
  if (!(width > 0) || !(height > 0)) {
    // Some browsers report no size for an SVG without one.
    if (!svg) throw new Error("the image is empty");
    width = 300;
    height = 300;
  }
  if (taints(source)) throw new Error(NO_CORS);
  let bitmap: ReadyImage["bitmap"] = source;
  const long = Math.max(width, height);
  const wanted = svg ? Math.min(SVG_MAX, Math.max(SVG_MIN, long * 2)) : Math.min(MAX_SIZE, long);
  if (svg || wanted !== long) {
    bitmap = toCanvas(source, (width * wanted) / long, (height * wanted) / long);
    width = bitmap.width;
    height = bitmap.height;
  }
  return { bitmap, width, height, mips: [bitmap] };
}

/** The halved copy of a picture to draw it at `level` halvings. */
export function mipOf(image: ReadyImage, level: number): CanvasImageSource {
  const most = Math.floor(Math.log2(Math.max(image.width, image.height)));
  const wanted = Math.max(0, Math.min(level, most));
  for (let i = image.mips.length; i <= wanted; i++) {
    image.mips.push(toCanvas(image.mips[i - 1] as CanvasImageSource, image.width / 2 ** i, image.height / 2 ** i));
  }
  return image.mips[wanted] as CanvasImageSource;
}

function loadElement(src: string, cors: boolean): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const image = new Image();
    if (cors) image.crossOrigin = "anonymous";
    image.onload = () => {
      // Decoding ahead keeps the first frame that shows the picture short.
      if (typeof image.decode === "function") image.decode().then(() => ok(image), () => ok(image));
      else ok(image);
    };
    image.onerror = () => fail(new Error("the image could not be loaded"));
    image.src = src;
  });
}

async function loadUrl(src: string): Promise<HTMLImageElement> {
  try {
    return await loadElement(src, true);
  } catch (error) {
    if (/^(?:data|blob):/i.test(src)) throw error;
    // Without CORS it loads or it does not exist: say which, as the fix differs.
    await loadElement(src, false);
    throw new Error(NO_CORS, { cause: error });
  }
}

function waitFor(image: HTMLImageElement): Promise<HTMLImageElement> {
  if (image.complete && image.naturalWidth > 0) return Promise.resolve(image);
  if (image.complete && image.src) return isSvg(image.src) ? Promise.resolve(image) : Promise.reject(new Error("the image could not be loaded"));
  return new Promise((ok, fail) => {
    image.addEventListener("load", () => ok(image), { once: true });
    image.addEventListener("error", () => fail(new Error("the image could not be loaded")), { once: true });
  });
}

export class ImageStore {
  private entries = new Map<ImageSource, Entry>();
  private destroyed = false;
  private waiting: (() => void)[] = [];

  constructor(
    private readonly onReady: () => void,
    private readonly onError: (error: ImageError) => void,
    private readonly onRelease: (image: ReadyImage) => void,
  ) {}

  /** Resolves when nothing is loading any more. */
  settled(): Promise<void> {
    return new Promise((done) => {
      this.waiting.push(done);
      this.notify();
    });
  }

  private notify(): void {
    if (this.waiting.length === 0) return;
    for (const entry of this.entries.values()) if (!entry.ready && !entry.failed) return;
    for (const done of this.waiting.splice(0)) done();
  }

  /** Whether the picture can never be shown. */
  hasFailed(src: ImageSource): boolean {
    return this.entries.get(src)?.failed === true;
  }

  get size(): number {
    return this.entries.size;
  }

  /** The picture, or null while it loads and when it failed. Asking for it starts the load. */
  get(src: ImageSource): ReadyImage | null {
    const entry = this.entries.get(src);
    if (entry) return entry.ready;
    const created: Entry = { ready: null, failed: false };
    this.entries.set(src, created);
    const svg = typeof src === "string" ? isSvg(src) : "src" in src && isSvg(src.src);
    if (typeof src !== "string" && !("naturalWidth" in src)) {
      // Bitmaps and canvases are there already: no placeholder frame.
      this.settle(src, created, () => prepare(src, false));
      return created.ready;
    }
    const pending = typeof src === "string" ? loadUrl(src) : waitFor(src as HTMLImageElement);
    pending.then(
      (image) => {
        if (this.entries.get(src) !== created) return;
        this.settle(src, created, () => prepare(image, svg));
        if (created.ready) this.onReady();
        this.notify();
      },
      (error: unknown) => {
        if (this.entries.get(src) === created) this.fail(src, created, error);
        this.notify();
      },
    );
    return null;
  }

  private settle(src: ImageSource, entry: Entry, make: () => ReadyImage): void {
    try {
      entry.ready = make();
    } catch (error) {
      this.fail(src, entry, error);
    }
  }

  private fail(src: ImageSource, entry: Entry, error: unknown): void {
    entry.failed = true;
    const reason = error instanceof Error ? error.message : String(error);
    const name = typeof src === "string" ? (src.length > 120 ? `${src.slice(0, 120)}…` : src) : "src" in src ? src.src.slice(0, 120) : "image";
    const report = new ImageError(`thoth-flow: ${reason}: ${name}`, src);
    // Never from inside a frame: the host may update the flow in its handler.
    queueMicrotask(() => {
      if (!this.destroyed) this.onError(report);
    });
  }

  /** Drops every picture that is not in `used`. */
  keep(used: ReadonlySet<ImageSource>): void {
    for (const [src, entry] of this.entries) {
      if (used.has(src)) continue;
      this.entries.delete(src);
      if (entry.ready) this.onRelease(entry.ready);
    }
    this.notify();
  }

  destroy(): void {
    this.destroyed = true;
    this.keep(new Set());
  }
}

/** Where a picture goes in its box: the drawn rectangle for its `fit`, before clipping to the box. */
export function fitImage(fit: "fill" | "contain" | "cover", x: number, y: number, w: number, h: number, iw: number, ih: number): { x: number; y: number; w: number; h: number } {
  if (fit === "fill") return { x, y, w, h };
  const scale = fit === "contain" ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  return { x: x + (w - iw * scale) / 2, y: y + (h - ih * scale) / 2, w: iw * scale, h: ih * scale };
}
