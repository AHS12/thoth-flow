/**
 * The single instanced WebGL2 batch every primitive goes through.
 *
 * One draw call renders rounded rectangles, shadows, text quads, line
 * segments and triangles in submission order, so layering is exact without a depth buffer.
 * All coordinates arrive already transformed to device pixels; the shaders
 * only evaluate signed distance functions for per-pixel anti-aliasing.
 */

import type { Atlas } from "./atlas";

export const STRIDE = 24;
export const MODE_RECT = 0;
export const MODE_TEXT = 1;
export const MODE_LINE = 2;
export const MODE_SHADOW = 3;
export const MODE_DASH = 4;
/** Filled triangle (arrowheads): corners in extra.xy, extra.zw and color2.xy. */
export const MODE_TRIANGLE = 5;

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

const FRAG = `#version 300 es
precision highp float;
in vec2 vPos;
flat in vec4 vBox;
flat in vec4 vColor;
flat in vec4 vColor2;
flat in vec4 vExtra;
flat in vec4 vParams;
uniform sampler2D uAtlas;
uniform vec2 uAtlasSize;
out vec4 outColor;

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
    vec2 texelPos = mix(vExtra.xy, vExtra.zw, t);
    if (vParams.y > 0.5) {
      // An opaque cell is solid right up to its edge. On a rotated quad the edge pixels
      // would otherwise be filtered against whatever sits beside the cell in the atlas
      // and show as a dark outline, so keep sampling inside the cell's own texels.
      // Unrotated quads sample texel centres, which this leaves untouched.
      texelPos = clamp(texelPos, vExtra.xy + 0.5, vExtra.zw - 0.5);
    }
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
  } else {
    float d = sdRoundBox(vPos - center, halfSize, vExtra);
    float blur = max(vParams.y, 0.5);
    outColor = premul(vColor) * (1.0 - smoothstep(-blur, blur, d));
  }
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
}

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

export class Batch implements RenderBatch {
  drawCalls = 0;
  data = new Float32Array(STRIDE * 4096);
  count = 0;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private instanceBuffer: WebGLBuffer;
  private bufferCapacity = 0;
  private uRes: WebGLUniformLocation | null;
  private uAtlasSize: WebGLUniformLocation | null;
  readonly texture: WebGLTexture;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly atlasSize: number) {
    const program = gl.createProgram();
    if (!program) throw new Error("thoth-flow: could not create program");
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`thoth-flow: program link failed: ${gl.getProgramInfoLog(program) ?? ""}`);
    }
    this.program = program;
    this.uRes = gl.getUniformLocation(program, "uRes");
    this.uAtlasSize = gl.getUniformLocation(program, "uAtlasSize");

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
      const location = i + 1;
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(location, 1);
    }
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

  begin(): void {
    this.count = 0;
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

    gl.useProgram(this.program);
    gl.uniform2f(this.uRes, width, height);
    gl.uniform2f(this.uAtlasSize, this.atlasSize, this.atlasSize);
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
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    this.drawCalls = 1;
    gl.bindVertexArray(null);
  }
}
