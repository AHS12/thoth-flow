/**
 * The single instanced WebGL2 batch every primitive goes through.
 *
 * One draw call renders rounded rectangles, shadows, text quads, line
 * segments and triangles in submission order, so layering is exact without a depth buffer.
 * All coordinates arrive already transformed to device pixels; the shaders
 * only evaluate signed distance functions for per-pixel anti-aliasing.
 *
 * Painter paths and images are instances too. They need more shader code, so they
 * have a second program that is compiled the first time a frame contains one; a
 * diagram without them keeps drawing with exactly the small program. Paths stay in
 * the single draw call. Images do as well, until a frame shows more different ones
 * than there are texture units: then the same instances are drawn in a few runs.
 */

import type { Atlas } from "./atlas";
import type { PathCmd } from "./display-list";
import type { ReadyImage } from "./images";
import { PathStore } from "./path-store";
import type { RGBA } from "./types";

export const STRIDE = 24;
export const MODE_RECT = 0;
export const MODE_TEXT = 1;
export const MODE_LINE = 2;
export const MODE_SHADOW = 3;
export const MODE_DASH = 4;
/** Filled triangle (arrowheads): corners in extra.xy, extra.zw and color2.xy. */
export const MODE_TRIANGLE = 5;
/** Painter path: color2 is (band height, band count, even-odd, first texel), extra is (origin, device px per unit). */
export const MODE_PATH = 6;
/** Picture: color is the texture rectangle at the box corners, color2.x the opacity, color2.y the mip level, extra the radii. */
export const MODE_IMAGE = 7;

/** Texture units for pictures; the atlas has unit 0 and path data unit 1. WebGL2 guarantees 16. */
const IMAGE_UNITS = 8;
const FIRST_IMAGE_UNIT = 2;

const VERT = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aBox;
layout(location=2) in vec4 aColor;
layout(location=3) in vec4 aColor2;
layout(location=4) in vec4 aExtra;
layout(location=5) in vec4 aParams;
layout(location=6) in vec4 aXform; // pivot.xy, sin, cos
uniform vec2 uRes;
out vec2 vPos;
flat out vec4 vBox;
flat out vec4 vColor;
flat out vec4 vColor2;
flat out vec4 vExtra;
flat out vec4 vParams;
void main() {
  float pad = aParams.z;
  vec2 p = mix(aBox.xy - pad, aBox.zw + pad, aCorner);
  // Fragments keep working in the unrotated frame; only the position turns.
  vPos = p;
  vec2 q = p - aXform.xy;
  p = aXform.xy + vec2(q.x * aXform.w - q.y * aXform.z, q.x * aXform.z + q.y * aXform.w);
  vBox = aBox;
  vColor = aColor;
  vColor2 = aColor2;
  vExtra = aExtra;
  vParams = aParams;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const FRAG = (rich: boolean) => `#version 300 es
precision highp float;
precision highp int;
in vec2 vPos;
flat in vec4 vBox;
flat in vec4 vColor;
flat in vec4 vColor2;
flat in vec4 vExtra;
flat in vec4 vParams;
uniform sampler2D uAtlas;
uniform vec2 uAtlasSize;
out vec4 outColor;
${rich ? RICH_DECLARATIONS : ""}
// r = (bottomRight, topRight, bottomLeft, topLeft), y pointing down.
float sdRoundBox(vec2 p, vec2 b, vec4 r) {
  r.xy = (p.x > 0.0) ? r.xy : r.zw;
  r.x = (p.y > 0.0) ? r.x : r.y;
  vec2 q = abs(p) - b + r.x;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r.x;
}

vec4 premul(vec4 c) { return vec4(c.rgb * c.a, c.a); }

// Signed distance to a triangle (Inigo Quilez), negative inside.
float sdTriangle(vec2 p, vec2 p0, vec2 p1, vec2 p2) {
  vec2 e0 = p1 - p0, e1 = p2 - p1, e2 = p0 - p2;
  vec2 v0 = p - p0, v1 = p - p1, v2 = p - p2;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)),
                   vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))),
                   vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}

void main() {
  int mode = int(vParams.x + 0.5);
  vec2 center = (vBox.xy + vBox.zw) * 0.5;
  vec2 halfSize = (vBox.zw - vBox.xy) * 0.5;

  if (mode == 0) {
    vec2 p = vPos - center;
    float d = sdRoundBox(p, halfSize, vExtra);
    float cover = clamp(0.5 - d, 0.0, 1.0);
    float sw = vParams.y;
    vec4 color = premul(vColor);
    if (sw > 0.0) {
      float inner = clamp(0.5 - (d + sw), 0.0, 1.0);
      vec4 stroke = premul(vColor2);
      float dash = vParams.w;
      if (dash > 0.0) {
        // Dashes run along whichever side is nearest; rounded corners stay solid.
        vec2 edge = abs(p) - halfSize;
        float along = edge.x > edge.y ? p.y + halfSize.y : p.x + halfSize.x;
        float corner = step(-max(max(vExtra.x, vExtra.y), max(vExtra.z, vExtra.w)), min(edge.x, edge.y));
        stroke *= max(corner, step(mod(along, dash * 1.6), dash));
      }
      color = mix(stroke, color, inner);
    }
    outColor = color * cover;
  } else if (mode == 1) {
    vec2 t = (vPos - vBox.xy) / (vBox.zw - vBox.xy);
    // On a rotated quad the edge pixels would otherwise be filtered against whatever sits
    // beside the cell in the atlas and show as an outline or stray dots, so keep sampling
    // inside the cell's own texels. Unrotated quads sample texel centres, which this
    // leaves untouched.
    vec2 texelPos = clamp(mix(vExtra.xy, vExtra.zw, t), vExtra.xy + 0.5, vExtra.zw - 0.5);
    vec2 uv = texelPos / uAtlasSize;
    // Canvas text is greyscale anti-aliased, which reads heavier than the
    // browser's own text for light-on-dark. Thin it slightly by luminance.
    vec4 texel = texture(uAtlas, uv);
    if (vParams.y > 0.5) {
      // Text already composited over its background by the browser's text engine.
      outColor = vec4(texel.rgb, 1.0);
    } else {
      float lum = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
      outColor = premul(vColor) * pow(texel.a, mix(0.95, 1.25, lum));
    }
  } else if (mode == 2) {
    vec2 a = vExtra.xy;
    vec2 ab = vExtra.zw - a;
    float h = clamp(dot(vPos - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
    float d = length(vPos - a - ab * h);
    outColor = premul(vColor) * clamp(vParams.y - d + 0.5, 0.0, 1.0);
  } else if (mode == 4) {
    // Dashes along a segment: vColor2 = (dash, period, phase), vParams.w = distance at the segment start.
    vec2 a = vExtra.xy;
    vec2 ab = vExtra.zw - a;
    float h = clamp(dot(vPos - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
    float d = length(vPos - a - ab * h);
    float along = vParams.w + h * length(ab) - vColor2.z;
    // Coverage of this pixel's span along the line by the dash, so dash ends are
    // anti-aliased like an SVG stroke instead of snapping on and off.
    float m = mod(along, vColor2.y);
    float on = clamp(min(m + 0.5, vColor2.x - m + 0.5), 0.0, 1.0) + clamp(m - vColor2.y + 0.5, 0.0, 1.0);
    on = min(on, 1.0);
    outColor = premul(vColor) * clamp(vParams.y - d + 0.5, 0.0, 1.0) * on;
  } else if (mode == 5) {
    float d = sdTriangle(vPos, vExtra.xy, vExtra.zw, vColor2.xy);
    outColor = premul(vColor) * clamp(0.5 - d, 0.0, 1.0);
  }${rich ? RICH_MODES : ""} else {
    float d = sdRoundBox(vPos - center, halfSize, vExtra);
    float blur = max(vParams.y, 0.5);
    outColor = premul(vColor) * (1.0 - smoothstep(-blur, blur, d));
  }
}`;

const RICH_DECLARATIONS = `
uniform highp sampler2D uPaths;
uniform sampler2D uImages[${IMAGE_UNITS}];

vec4 pathTexel(int i) { return texelFetch(uPaths, ivec2(i & 2047, i >> 11), 0); }

// Integral of clamp(u, 0, 1).
float ramp(float u) { return u <= 0.0 ? 0.0 : u < 1.0 ? 0.5 * u * u : u - 0.5; }

// Area of this pixel the shape covers, counted with the winding direction. For every edge
// the pixel's rows cross: how much of the pixel lies to the right of it.
float pathArea(vec2 lo, vec2 hi) {
  float bandHeight = vColor2.x;
  int bands = int(vColor2.y + 0.5);
  int base = int(vColor2.w + 0.5);
  int from = clamp(int(floor(lo.y / bandHeight)), 0, bands - 1);
  int to = clamp(int(floor(hi.y / bandHeight)), 0, bands - 1);
  float width = hi.x - lo.x;
  float area = 0.0;
  for (int b = from; b <= to; b++) {
    vec4 head = pathTexel(base + b);
    int first = base + int(head.x + 0.5);
    int count = int(head.y + 0.5);
    for (int i = 0; i < count; i++) {
      vec4 e = pathTexel(first + i);
      // Edges are sorted by their left end: nothing further right can touch this pixel.
      if (min(e.x, e.z) >= hi.x) break;
      float top = max(min(e.y, e.w), lo.y);
      float bottom = min(max(e.y, e.w), hi.y);
      if (bottom <= top) continue;
      float slope = (e.z - e.x) / (e.w - e.y);
      float ua = (hi.x - (e.x + (top - e.y) * slope)) / width;
      float ub = (hi.x - (e.x + (bottom - e.y) * slope)) / width;
      float part;
      if (min(ua, ub) >= 1.0) part = 1.0;
      else if (max(ua, ub) <= 0.0) part = 0.0;
      else if (abs(ub - ua) < 0.001) part = clamp((ua + ub) * 0.5, 0.0, 1.0);
      else part = (ramp(ub) - ramp(ua)) / (ub - ua);
      area += (e.w > e.y ? 1.0 : -1.0) * (bottom - top) * part;
    }
  }
  return area / (hi.y - lo.y);
}

// Sampler arrays only take constant indices. The mip level is explicit, so branching is safe.
vec4 picture(int slot, vec2 uv, float level) {
${Array.from({ length: IMAGE_UNITS }, (_, i) => `  ${i === IMAGE_UNITS - 1 ? "" : `if (slot == ${i}) `}return textureLod(uImages[${i}], uv, level);`).join("\n")}
}
`;

const RICH_MODES = ` else if (mode == ${MODE_PATH}) {
    vec2 lo = (vPos - 0.5 - vExtra.xy) / vExtra.zw;
    float area = abs(pathArea(lo, lo + 1.0 / vExtra.zw));
    // Nonzero: overlaps still cover once. Even-odd: every second layer is a hole.
    float cover = vColor2.z > 0.5 ? abs(area - 2.0 * floor(area * 0.5 + 0.5)) : min(area, 1.0);
    outColor = premul(vColor) * min(cover * vParams.y, 1.0);
  } else if (mode == ${MODE_IMAGE}) {
    vec2 size = vBox.zw - vBox.xy;
    vec2 uv = mix(vColor.xy, vColor.zw, (vPos - vBox.xy) / size);
    float cover = clamp(0.5 - sdRoundBox(vPos - center, halfSize, vExtra), 0.0, 1.0);
    // A contained picture ends inside its box: fade at its own edge too.
    vec2 inside = min(uv, 1.0 - uv) * size / (vColor.zw - vColor.xy);
    cover = min(cover, clamp(min(inside.x, inside.y) + 0.5, 0.0, 1.0));
    outColor = picture(int(vParams.w + 0.5), uv, vColor2.y) * (cover * vColor2.x);
  }`;

/**
 * What the engine writes primitives into each frame. Every primitive is one
 * STRIDE-float record; `present` turns the records into pixels. The WebGL2
 * batch draws them in one instanced call; the Canvas 2D fallback replays them.
 */
export interface RenderBatch {
  data: Float32Array;
  count: number;
  /** Draw calls the last `present` issued: GPU draws for WebGL2, 2D drawing operations for Canvas 2D. */
  drawCalls: number;
  begin(): void;
  /** Reserves one record and returns its offset into `data`. */
  next(): number;
  /** Draws the records written since `begin` onto the canvas. */
  present(atlas: Atlas, width: number, height: number): void;
  /** Writes the fill or stroke of a path whose origin is at (x, y) in device px; returns its offset, or -1 when nothing is drawn. */
  path(cmd: PathCmd, part: "fill" | "stroke", x: number, y: number, scale: number, color: RGBA): number;
  /** Writes a picture over the box, with the texture rectangle `uv` at its corners; returns its offset. */
  image(image: ReadyImage, box: readonly [number, number, number, number], uv: readonly [number, number, number, number], radii: readonly [number, number, number, number], opacity: number, level: number): number;
  /** A picture is no longer used. */
  releaseImage(image: ReadyImage): void;
  /** Shapes did not fit: `resetPaths` and draw the frame again. */
  readonly pathsFull: boolean;
  resetPaths(): void;
}

/** Strokes thinner than a pixel fade with their width, down to this much, as edges do. */
export const MIN_STROKE_PX = 0.06;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("thoth-flow: could not create shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`thoth-flow: shader compile failed: ${log ?? ""}`);
  }
  return shader;
}

interface Program {
  program: WebGLProgram;
  uRes: WebGLUniformLocation | null;
  uAtlasSize: WebGLUniformLocation | null;
}

function link(gl: WebGL2RenderingContext, rich: boolean): Program {
  const program = gl.createProgram();
  if (!program) throw new Error("thoth-flow: could not create program");
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG(rich)));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`thoth-flow: program link failed: ${gl.getProgramInfoLog(program) ?? ""}`);
  }
  if (rich) {
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, "uPaths"), 1);
    gl.uniform1iv(
      gl.getUniformLocation(program, "uImages"),
      Array.from({ length: IMAGE_UNITS }, (_, i) => FIRST_IMAGE_UNIT + i),
    );
  }
  return { program, uRes: gl.getUniformLocation(program, "uRes"), uAtlasSize: gl.getUniformLocation(program, "uAtlasSize") };
}

export class Batch implements RenderBatch {
  drawCalls = 0;
  data = new Float32Array(STRIDE * 4096);
  count = 0;
  private program: Program;
  /** Also draws paths and pictures. Built when first needed. */
  private richProgram: Program | null = null;
  private paths: PathStore;
  /** This frame has paths or pictures. */
  private rich = false;
  private hasPaths = false;
  /** Pictures of this frame: record index and picture, in drawing order. */
  private pictures: { index: number; image: ReadyImage }[] = [];
  private textures = new Map<ReadyImage, WebGLTexture>();
  private vao: WebGLVertexArrayObject;
  private instanceBuffer: WebGLBuffer;
  private bufferCapacity = 0;
  readonly texture: WebGLTexture;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly atlasSize: number) {
    this.program = link(gl, false);
    this.paths = new PathStore(gl);

    const vao = gl.createVertexArray();
    const corners = gl.createBuffer();
    const instances = gl.createBuffer();
    const texture = gl.createTexture();
    if (!vao || !corners || !instances || !texture) throw new Error("thoth-flow: could not allocate GL resources");
    this.vao = vao;
    this.instanceBuffer = instances;
    this.texture = texture;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (let i = 0; i < 6; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribDivisor(i + 1, 1);
    }
    this.startAt(0);
    gl.bindVertexArray(null);

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Points the instance attributes at a record; WebGL2 has no "first instance" for a draw. */
  private startAt(record: number): void {
    const gl = this.gl;
    for (let i = 0; i < 6; i++) gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, STRIDE * 4, record * STRIDE * 4 + i * 16);
  }

  begin(): void {
    this.count = 0;
    this.rich = false;
    this.hasPaths = false;
    this.pictures.length = 0;
    this.paths.beginFrame();
  }

  get pathsFull(): boolean {
    return this.paths.full;
  }

  resetPaths(): void {
    this.paths.reset();
  }

  path(cmd: PathCmd, part: "fill" | "stroke", x: number, y: number, scale: number, color: RGBA): number {
    const shape = this.paths.get(cmd, part, scale);
    if (!shape) return -1;
    // Fills are stored unscaled, strokes at the size they are drawn in flow units.
    const sx = part === "fill" ? cmd.sx * scale : scale;
    const sy = part === "fill" ? cmd.sy * scale : scale;
    const originX = x + shape.x0 * sx;
    const originY = y + shape.y0 * sy;
    const o = this.next();
    const d = this.data;
    d[o] = originX;
    d[o + 1] = originY;
    d[o + 2] = x + shape.x1 * sx;
    d[o + 3] = y + shape.y1 * sy;
    d[o + 4] = color[0];
    d[o + 5] = color[1];
    d[o + 6] = color[2];
    d[o + 7] = color[3];
    d[o + 8] = shape.bandHeight;
    d[o + 9] = shape.bands;
    d[o + 10] = part === "fill" && cmd.rule === "evenodd" ? 1 : 0;
    d[o + 11] = shape.base;
    d[o + 12] = originX;
    d[o + 13] = originY;
    d[o + 14] = sx;
    d[o + 15] = sy;
    d[o + 16] = MODE_PATH;
    // Area coverage already fades a thin stroke; this only keeps hairlines from vanishing.
    const width = cmd.sw * scale;
    d[o + 17] = part === "stroke" && width < MIN_STROKE_PX ? MIN_STROKE_PX / width : 1;
    d[o + 18] = 1;
    d[o + 19] = 0;
    this.rich = true;
    this.hasPaths = true;
    return o;
  }

  image(image: ReadyImage, box: readonly [number, number, number, number], uv: readonly [number, number, number, number], radii: readonly [number, number, number, number], opacity: number, level: number): number {
    this.pictures.push({ index: this.count, image });
    const o = this.next();
    const d = this.data;
    for (let i = 0; i < 4; i++) {
      d[o + i] = box[i] as number;
      d[o + 4 + i] = uv[i] as number;
      d[o + 12 + i] = radii[i] as number;
    }
    d[o + 8] = opacity;
    d[o + 9] = level;
    d[o + 10] = 0;
    d[o + 11] = 0;
    d[o + 16] = MODE_IMAGE;
    d[o + 17] = 0;
    d[o + 18] = 1;
    d[o + 19] = 0;
    this.rich = true;
    return o;
  }

  releaseImage(image: ReadyImage): void {
    const texture = this.textures.get(image);
    if (!texture) return;
    this.textures.delete(image);
    this.gl.deleteTexture(texture);
  }

  private textureOf(image: ReadyImage): WebGLTexture | null {
    const existing = this.textures.get(image);
    if (existing) return existing;
    const gl = this.gl;
    const texture = gl.createTexture();
    if (!texture) return null;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    // Premultiplied, like everything else drawn, so transparent edges do not pick up dark fringes.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image.bitmap);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(image, texture);
    return texture;
  }

  /**
   * Gives every picture a texture unit and cuts the frame into runs wherever a run
   * would need more units than there are. Most frames are a single run.
   */
  private planRuns(): { end: number; images: ReadyImage[] }[] {
    const runs: { end: number; images: ReadyImage[] }[] = [];
    let images: ReadyImage[] = [];
    for (const { index, image } of this.pictures) {
      let slot = images.indexOf(image);
      if (slot < 0) {
        if (images.length === IMAGE_UNITS) {
          runs.push({ end: index, images });
          images = [];
        }
        slot = images.push(image) - 1;
      }
      this.data[index * STRIDE + 19] = slot;
    }
    runs.push({ end: this.count, images });
    return runs;
  }

  /** Reserves one instance and returns its offset into `data`. */
  next(): number {
    const offset = this.count * STRIDE;
    if (offset + STRIDE > this.data.length) {
      const grown = new Float32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    this.count++;
    return offset;
  }

  present(atlas: Atlas, width: number, height: number): void {
    this.gl.activeTexture(this.gl.TEXTURE0);
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
    atlas.upload(this.gl);
    this.flush(width, height);
  }

  flush(width: number, height: number): void {
    const gl = this.gl;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.drawCalls = 0;
    if (this.count === 0) return;

    if (this.rich && !this.richProgram) this.richProgram = link(gl, true);
    const { program, uRes, uAtlasSize } = this.rich && this.richProgram ? this.richProgram : this.program;
    const runs = this.pictures.length > 0 ? this.planRuns() : null;
    if (runs) for (const run of runs) for (const image of run.images) this.textureOf(image);
    gl.useProgram(program);
    gl.uniform2f(uRes, width, height);
    gl.uniform2f(uAtlasSize, this.atlasSize, this.atlasSize);
    if (this.hasPaths) {
      gl.activeTexture(gl.TEXTURE1);
      this.paths.bind();
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    const used = this.data.subarray(0, this.count * STRIDE);
    if (this.data.length > this.bufferCapacity) {
      gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
      this.bufferCapacity = this.data.length;
    } else {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, used);
    }
    if (!runs) {
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
      this.drawCalls = 1;
    } else {
      let start = 0;
      for (const run of runs) {
        run.images.forEach((image, unit) => {
          gl.activeTexture(gl.TEXTURE0 + FIRST_IMAGE_UNIT + unit);
          gl.bindTexture(gl.TEXTURE_2D, this.textureOf(image));
        });
        if (start > 0) this.startAt(start);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, run.end - start);
        start = run.end;
        this.drawCalls++;
      }
      if (runs.length > 1) this.startAt(0);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindVertexArray(null);
  }
}
