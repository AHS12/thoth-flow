/**
 * Edge routing: smooth step, step, straight, bezier and simple bezier.
 *
 * The routing rules are ports of `getSmoothStepPath`, `getBezierPath` and
 * `getSimpleBezierPath` from @xyflow/system (MIT, © webkid GmbH), so edges
 * land exactly where XY Flow would put them. Instead of an SVG path string
 * each returns a flattened polyline the GPU batch draws as line segments;
 * hit testing, dashes and `pointAt` all read that same polyline.
 */
import { type EdgeEnds, type EdgeGeometry, type EdgeOffset, type EdgePathType, type NodeBox, type Side, type XY } from "./types";

/** Unit vector out of a node for each side. */
export const DIR: Record<Side, XY> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

const dist = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y);

export interface RouteInput {
  source: XY;
  sourceSide: Side;
  target: XY;
  targetSide: Side;
  centerX?: number | undefined;
  centerY?: number | undefined;
  /** Straight run out of each handle; `{ source, target }` for a different one at each end. Default 20. */
  offset?: EdgeOffset;
  borderRadius?: number;
  /** Bend of the bezier paths. Default 0.25, as in XY Flow. */
  curvature?: number;
}

/** The corner points of a step path, and where its label goes. */
export function stepRoute({ source, sourceSide, target, targetSide, centerX: cxIn, centerY: cyIn, offset = 20 }: RouteInput): { points: XY[]; centerX: number; centerY: number } {
  const sourceOffset = typeof offset === "number" ? offset : offset.source;
  const targetOffset = typeof offset === "number" ? offset : offset.target;
  const sourceDir = DIR[sourceSide];
  const targetDir = DIR[targetSide];
  const sourceGapped = { x: source.x + sourceDir.x * sourceOffset, y: source.y + sourceDir.y * sourceOffset };
  const targetGapped = { x: target.x + targetDir.x * targetOffset, y: target.y + targetDir.y * targetOffset };

  const horizontal = sourceSide === "left" || sourceSide === "right";
  const dir = horizontal
    ? { x: sourceGapped.x < targetGapped.x ? 1 : -1, y: 0 }
    : { x: 0, y: sourceGapped.y < targetGapped.y ? 1 : -1 };
  const axis: "x" | "y" = dir.x !== 0 ? "x" : "y";
  const currDir = dir[axis];

  let points: XY[];
  let centerX: number;
  let centerY: number;
  const sourceGapOffset = { x: 0, y: 0 };
  const targetGapOffset = { x: 0, y: 0 };

  if (sourceDir[axis] * targetDir[axis] === -1) {
    centerX = cxIn ?? (axis === "x" ? sourceGapped.x + (targetGapped.x - sourceGapped.x) * 0.5 : (sourceGapped.x + targetGapped.x) / 2);
    centerY = cyIn ?? (axis === "x" ? (sourceGapped.y + targetGapped.y) / 2 : sourceGapped.y + (targetGapped.y - sourceGapped.y) * 0.5);
    const verticalSplit = [
      { x: centerX, y: sourceGapped.y },
      { x: centerX, y: targetGapped.y },
    ];
    const horizontalSplit = [
      { x: sourceGapped.x, y: centerY },
      { x: targetGapped.x, y: centerY },
    ];
    if (sourceDir[axis] === currDir) {
      points = axis === "x" ? verticalSplit : horizontalSplit;
    } else {
      points = axis === "x" ? horizontalSplit : verticalSplit;
    }
  } else {
    const sourceTarget = [{ x: sourceGapped.x, y: targetGapped.y }];
    const targetSource = [{ x: targetGapped.x, y: sourceGapped.y }];
    if (axis === "x") {
      points = sourceDir.x === currDir ? targetSource : sourceTarget;
    } else {
      points = sourceDir.y === currDir ? sourceTarget : targetSource;
    }

    if (sourceSide === targetSide) {
      const diff = Math.abs(source[axis] - target[axis]);
      // The end whose run is cut short so the two do not double back over each other.
      const cutSource = sourceDir[axis] === currDir;
      const run = cutSource ? sourceOffset : targetOffset;
      if (diff <= run) {
        const gapOffset = Math.min(run - 1, run - diff);
        if (cutSource) {
          sourceGapOffset[axis] = (sourceGapped[axis] > source[axis] ? -1 : 1) * gapOffset;
        } else {
          targetGapOffset[axis] = (targetGapped[axis] > target[axis] ? -1 : 1) * gapOffset;
        }
      }
    } else {
      const opposite: "x" | "y" = axis === "x" ? "y" : "x";
      const isSameDir = sourceDir[axis] === targetDir[opposite];
      const gt = sourceGapped[opposite] > targetGapped[opposite];
      const lt = sourceGapped[opposite] < targetGapped[opposite];
      const flip =
        (sourceDir[axis] === 1 && ((!isSameDir && gt) || (isSameDir && lt))) ||
        (sourceDir[axis] !== 1 && ((!isSameDir && lt) || (isSameDir && gt)));
      if (flip) points = axis === "x" ? sourceTarget : targetSource;
    }

    const sourceGapPoint = { x: sourceGapped.x + sourceGapOffset.x, y: sourceGapped.y + sourceGapOffset.y };
    const targetGapPoint = { x: targetGapped.x + targetGapOffset.x, y: targetGapped.y + targetGapOffset.y };
    const first = points[0] ?? sourceGapPoint;
    const maxX = Math.max(Math.abs(sourceGapPoint.x - first.x), Math.abs(targetGapPoint.x - first.x));
    const maxY = Math.max(Math.abs(sourceGapPoint.y - first.y), Math.abs(targetGapPoint.y - first.y));
    if (maxX >= maxY) {
      centerX = (sourceGapPoint.x + targetGapPoint.x) / 2;
      centerY = first.y;
    } else {
      centerX = first.x;
      centerY = (sourceGapPoint.y + targetGapPoint.y) / 2;
    }
  }

  return {
    points: [
      source,
      { x: sourceGapped.x + sourceGapOffset.x, y: sourceGapped.y + sourceGapOffset.y },
      ...points,
      { x: targetGapped.x + targetGapOffset.x, y: targetGapped.y + targetGapOffset.y },
      target,
    ],
    centerX,
    centerY,
  };
}

const BEND_STEPS = 6;

/** Joins points with straight lines, rounding every corner by up to `radius`. */
function roundCorners(points: readonly XY[], radius: number, bendSteps: number): Float32Array {
  const flat: number[] = [];
  const push = (x: number, y: number) => {
    const n = flat.length;
    if (n >= 2 && flat[n - 2] === x && flat[n - 1] === y) return;
    flat.push(x, y);
  };

  for (let i = 0; i < points.length; i++) {
    const p = points[i] as XY;
    if (i === 0 || i === points.length - 1) {
      push(p.x, p.y);
      continue;
    }
    const a = points[i - 1] as XY;
    const c = points[i + 1] as XY;
    const straight = (a.x === p.x && p.x === c.x) || (a.y === p.y && p.y === c.y);
    const bend = Math.min(dist(a, p) / 2, dist(p, c) / 2, radius);
    if (straight || bend <= 0) {
      push(p.x, p.y);
      continue;
    }
    // Same construction as XY Flow: a quadratic curve with the corner as control point.
    const inLen = dist(a, p);
    const outLen = dist(p, c);
    const sx = p.x + ((a.x - p.x) / inLen) * bend;
    const sy = p.y + ((a.y - p.y) / inLen) * bend;
    const ex = p.x + ((c.x - p.x) / outLen) * bend;
    const ey = p.y + ((c.y - p.y) / outLen) * bend;
    for (let s = 0; s <= bendSteps; s++) {
      const t = s / bendSteps;
      const u = 1 - t;
      push(u * u * sx + 2 * u * t * p.x + t * t * ex, u * u * sy + 2 * u * t * p.y + t * t * ey);
    }
  }

  return new Float32Array(flat);
}

export function smoothStepGeometry(input: RouteInput): EdgeGeometry {
  const { points, centerX, centerY } = stepRoute(input);
  return polylineGeometry(roundCorners(points, input.borderRadius ?? 5, BEND_STEPS), centerX, centerY);
}

/**
 * A path straight through the given points (both ends included), with `borderRadius`
 * rounding its corners. The label sits halfway along it.
 */
export function routeGeometry(points: readonly XY[], borderRadius = 0): EdgeGeometry {
  // Corners may be as large as the caller likes here, so large ones get more segments.
  const steps = Math.min(32, Math.max(BEND_STEPS, Math.ceil(Math.sqrt(borderRadius) * 1.5)));
  const pts = roundCorners(points, borderRadius, steps);
  // Both ends in one spot still have to be a line, or there is nothing to measure.
  const geometry = polylineGeometry(pts.length >= 4 ? pts : new Float32Array([pts[0] ?? 0, pts[1] ?? 0, pts[0] ?? 0, pts[1] ?? 0]), 0, 0);
  const middle = geometry.pointAt(geometry.length / 2);
  geometry.labelX = middle.x;
  geometry.labelY = middle.y;
  return geometry;
}

/** Where a line from `from` along (dx, dy) leaves a node's outline. */
function exitPoint(box: NodeBox, from: XY, dx: number, dy: number): { x: number; y: number; side: Side } {
  const radians = (box.rotation * Math.PI) / 180;
  const sin = Math.sin(radians);
  const cos = Math.cos(radians);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const hw = box.width / 2;
  const hh = box.height / 2;
  // In the node's own frame, where it is upright and centred on the origin.
  const turn = (x: number, y: number) => ({ x: x * cos + y * sin, y: -x * sin + y * cos });
  const local = turn(from.x - cx, from.y - cy);
  const ox = Math.max(-hw, Math.min(hw, local.x));
  const oy = Math.max(-hh, Math.min(hh, local.y));
  const d = turn(dx, dy);
  const reachX = d.x === 0 ? Infinity : ((d.x > 0 ? hw : -hw) - ox) / d.x;
  const reachY = d.y === 0 ? Infinity : ((d.y > 0 ? hh : -hh) - oy) / d.y;
  const t = Math.min(reachX, reachY);
  const px = ox + d.x * t;
  const py = oy + d.y * t;
  const nx = reachX <= reachY ? Math.sign(d.x) : 0;
  const ny = reachX <= reachY ? 0 : Math.sign(d.y);
  // Back on screen, the side is the direction the (possibly turned) edge of the box faces most.
  const outX = nx * cos - ny * sin;
  const outY = nx * sin + ny * cos;
  const side: Side = Math.abs(outX) >= Math.abs(outY) ? (outX > 0 ? "right" : "left") : outY > 0 ? "bottom" : "top";
  return { x: cx + px * cos - py * sin, y: cy + px * sin + py * cos, side };
}

/**
 * Attach points on the outlines of two nodes, where the line between their centres
 * crosses them. `shift` moves that line sideways (to the left of source to target), for
 * edges that run next to each other. Null when the centres coincide, as there is no
 * direction to take then.
 */
export function floatingEnds(source: NodeBox, target: NodeBox, shift = 0): EdgeEnds | null {
  const a = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  const b = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  const length = dist(a, b);
  if (!(length > 0)) return null;
  const dx = (b.x - a.x) / length;
  const dy = (b.y - a.y) / length;
  const nx = dy * shift;
  const ny = -dx * shift;
  return {
    source: exitPoint(source, { x: a.x + nx, y: a.y + ny }, dx, dy),
    target: exitPoint(target, { x: b.x + nx, y: b.y + ny }, -dx, -dy),
  };
}

/** Direction of a polyline at one end, pointing out of the path. */
export function endDirection(pts: Float32Array, atEnd: boolean): XY {
  const n = pts.length;
  const ex = pts[atEnd ? n - 2 : 0] as number;
  const ey = pts[atEnd ? n - 1 : 1] as number;
  // Skips points on top of the end: they give no direction.
  for (let i = atEnd ? n - 4 : 2; i >= 0 && i < n; i += atEnd ? -2 : 2) {
    const dx = ex - (pts[i] as number);
    const dy = ey - (pts[i + 1] as number);
    if (dx !== 0 || dy !== 0) return { x: dx, y: dy };
  }
  return { x: 1, y: 0 };
}

/** Wraps a flattened polyline as an `EdgeGeometry` with its length and a label point. */
function polylineGeometry(pts: Float32Array, labelX: number, labelY: number): EdgeGeometry {
  let length = 0;
  for (let i = 2; i < pts.length; i += 2) {
    length += Math.hypot((pts[i] as number) - (pts[i - 2] as number), (pts[i + 1] as number) - (pts[i - 1] as number));
  }

  const start = endDirection(pts, false);
  const end = endDirection(pts, true);
  return {
    points: pts,
    length,
    labelX,
    labelY,
    startAngle: Math.atan2(start.y, start.x),
    endAngle: Math.atan2(end.y, end.x),
    pointAt(distance: number): XY {
      let remaining = Math.max(0, Math.min(distance, length));
      for (let i = 2; i < pts.length; i += 2) {
        const x0 = pts[i - 2] as number;
        const y0 = pts[i - 1] as number;
        const x1 = pts[i] as number;
        const y1 = pts[i + 1] as number;
        const seg = Math.hypot(x1 - x0, y1 - y0);
        if (remaining <= seg && seg > 0) {
          const t = remaining / seg;
          return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
        }
        remaining -= seg;
      }
      return { x: pts[pts.length - 2] ?? 0, y: pts[pts.length - 1] ?? 0 };
    },
  };
}

/** A straight line between the two handles. */
export function straightGeometry(input: RouteInput): EdgeGeometry {
  const { source: a, target: b } = input;
  return polylineGeometry(new Float32Array([a.x, a.y, b.x, b.y]), (a.x + b.x) / 2, (a.y + b.y) / 2);
}

/** XY Flow's `step` edge: a smooth step without rounded corners. */
export function stepGeometry(input: RouteInput): EdgeGeometry {
  return smoothStepGeometry({ ...input, borderRadius: 0 });
}

/** Control point offset of XY Flow's bezier edge. */
function controlOffset(distance: number, curvature: number): number {
  return distance >= 0 ? 0.5 * distance : curvature * 25 * Math.sqrt(-distance);
}

function bezierControl(side: Side, x1: number, y1: number, x2: number, y2: number, curvature: number): XY {
  switch (side) {
    case "left":
      return { x: x1 - controlOffset(x1 - x2, curvature), y: y1 };
    case "right":
      return { x: x1 + controlOffset(x2 - x1, curvature), y: y1 };
    case "top":
      return { x: x1, y: y1 - controlOffset(y1 - y2, curvature) };
    case "bottom":
      return { x: x1, y: y1 + controlOffset(y2 - y1, curvature) };
  }
}

function simpleControl(side: Side, x1: number, y1: number, x2: number, y2: number): XY {
  return side === "left" || side === "right" ? { x: 0.5 * (x1 + x2), y: y1 } : { x: x1, y: 0.5 * (y1 + y2) };
}

/**
 * Flattens a cubic curve. The segment count follows the control polygon's length
 * (12 to 64 segments), fine enough to stay smooth at the maximum zoom on a
 * high-density screen. Done once per geometry change, not per frame; when zoomed
 * out the batch merges segments under 1.5 device px, so the extra points cost nothing there.
 */
function cubicGeometry(a: XY, c1: XY, c2: XY, b: XY): EdgeGeometry {
  const hull = Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(b.x - c2.x, b.y - c2.y);
  const steps = Math.min(64, Math.max(12, Math.ceil(hull / 8)));
  const pts = new Float32Array((steps + 1) * 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const w0 = u * u * u;
    const w1 = 3 * u * u * t;
    const w2 = 3 * u * t * t;
    const w3 = t * t * t;
    pts[i * 2] = w0 * a.x + w1 * c1.x + w2 * c2.x + w3 * b.x;
    pts[i * 2 + 1] = w0 * a.y + w1 * c1.y + w2 * c2.y + w3 * b.y;
  }
  // The curve's point at t = 0.5, where XY Flow puts the label.
  const labelX = a.x * 0.125 + c1.x * 0.375 + c2.x * 0.375 + b.x * 0.125;
  const labelY = a.y * 0.125 + c1.y * 0.375 + c2.y * 0.375 + b.y * 0.125;
  return polylineGeometry(pts, labelX, labelY);
}

/** XY Flow's `default` (bezier) edge. */
export function bezierGeometry(input: RouteInput): EdgeGeometry {
  const { source: a, target: b, sourceSide, targetSide } = input;
  const curvature = input.curvature ?? 0.25;
  return cubicGeometry(a, bezierControl(sourceSide, a.x, a.y, b.x, b.y, curvature), bezierControl(targetSide, b.x, b.y, a.x, a.y, curvature), b);
}

/** XY Flow's `simplebezier` edge. */
export function simpleBezierGeometry(input: RouteInput): EdgeGeometry {
  const { source: a, target: b, sourceSide, targetSide } = input;
  return cubicGeometry(a, simpleControl(sourceSide, a.x, a.y, b.x, b.y), simpleControl(targetSide, b.x, b.y, a.x, a.y), b);
}

/** Geometry for any of the built-in path types. */
export function edgePathGeometry(path: EdgePathType, input: RouteInput): EdgeGeometry {
  switch (path) {
    case "straight":
      return straightGeometry(input);
    case "step":
      return stepGeometry(input);
    case "bezier":
      return bezierGeometry(input);
    case "simplebezier":
      return simpleBezierGeometry(input);
    default:
      return smoothStepGeometry(input);
  }
}

/** Squared distance from a point to the polyline, in flow units. */
export function distanceToPolylineSq(pts: Float32Array, px: number, py: number): number {
  let best = Infinity;
  for (let i = 2; i < pts.length; i += 2) {
    const x0 = pts[i - 2] as number;
    const y0 = pts[i - 1] as number;
    const dx = (pts[i] as number) - x0;
    const dy = (pts[i + 1] as number) - y0;
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len));
    const ex = x0 + dx * t - px;
    const ey = y0 + dy * t - py;
    const d = ex * ex + ey * ey;
    if (d < best) best = d;
  }
  return best;
}
