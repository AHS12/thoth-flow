/**
 * The home page hero: a live Thoth Flow canvas that draws how Thoth Flow
 * itself fits together. Your data and renderers flow into the engine, and the
 * engine feeds every framework entry point. Edges animate; nodes can be dragged.
 */
import {
  parseColor,
  withAlpha,
  type EdgeRenderer,
  type EdgeRenderers,
  type FlowEdge,
  type FlowNode,
  type FontSpec,
  type IconDef,
  type NodeRenderer,
  type NodeRenderers,
  type RGBA,
} from 'thoth-flow'
import { PALETTES, type ThemeName } from '@examples/shared'

const SANS = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

interface ChipData extends Record<string, unknown> {
  label: string
  sub: string
  color: string
  /** Text in the coloured tile, when there is no icon. */
  mark?: string
  icon?: IconDef
}
interface EngineData extends Record<string, unknown> {
  label: string
  sub: string
}
type ChipNode = FlowNode & { type: 'chip'; data: ChipData }
type EngineNode = FlowNode & { type: 'engine'; data: EngineData }
type HeroEdge = FlowEdge & { data: { color: string; speed: number } }

const CHIP_W = 176
const CHIP_H = 48
const ENGINE_W = 196
const ENGINE_H = 150

const label: FontSpec = { family: SANS, size: 13, weight: 600 }
const sub: FontSpec = { family: MONO, size: 10.5 }
const mark: FontSpec = { family: SANS, size: 12, weight: 800 }
const engineTitle: FontSpec = { family: SANS, size: 17, weight: 700 }
const engineSub: FontSpec = { family: MONO, size: 11 }
const WHITE: RGBA = [1, 1, 1, 1]

const icon = (id: string, paths: string[]): IconDef => ({ id, viewBox: 24, strokeWidth: 2, paths })
const BRACES = icon('hero-braces', [
  'M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1',
  'M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1',
])
const SHARE = icon('hero-share', [
  'M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  'M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  'M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  'm8.59 13.51 6.83 3.98',
  'm15.41 6.51-6.82 3.98',
])
const PEN = icon('hero-pen', [
  'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
])

const renderers = new Map<ThemeName, { nodeTypes: NodeRenderers; edgeTypes: EdgeRenderers }>()

export function heroRenderers(theme: ThemeName) {
  const cached = renderers.get(theme)
  if (cached) return cached
  const t = PALETTES[theme]
  const dark = theme === 'dark'

  const chip: NodeRenderer<ChipNode> = {
    measure: () => ({ width: CHIP_W, height: CHIP_H }),
    draw(node, p, state) {
      const color = parseColor(node.data.color)
      p.shadow(0, 0, CHIP_W, CHIP_H, { color: t.shadow, blur: 14, offsetY: 4, radius: 12 })
      p.rect(0, 0, CHIP_W, CHIP_H, { fill: t.card, stroke: state.selected ? color : t.border, strokeWidth: state.selected ? 2 : 1, radius: 12 })
      p.rect(8, 8, 32, 32, { fill: color, radius: 8 })
      if (node.data.icon) p.icon(node.data.icon, 15, 15, 18, WHITE)
      else p.text(node.data.mark ?? '', 24, 24, { font: mark, color: node.data.color === '#f7df1e' ? parseColor('#1a1a1a') : WHITE, align: 'center', background: color })
      p.text(node.data.label, 50, 18, { font: label, color: t.text, maxWidth: CHIP_W - 60, background: t.card })
      p.text(node.data.sub, 50, 33, { font: sub, color: t.muted, maxWidth: CHIP_W - 60, background: t.card })
    },
    lodColor: (node) => parseColor(node.data.color),
    handle: (_n, _id, kind) => (kind === 'source' ? { x: CHIP_W, y: CHIP_H / 2, side: 'right' } : { x: 0, y: CHIP_H / 2, side: 'left' }),
  }

  const accent = t.accent
  const engine: NodeRenderer<EngineNode> = {
    measure: () => ({ width: ENGINE_W, height: ENGINE_H }),
    draw(node, p, state) {
      p.shadow(0, 0, ENGINE_W, ENGINE_H, { color: withAlpha(accent, dark ? 0.55 : 0.35), blur: 28, offsetY: 6, radius: 18 })
      p.rect(0, 0, ENGINE_W, ENGINE_H, { fill: accent, stroke: state.selected ? t.text : accent, strokeWidth: 2, radius: 18 })
      p.text(node.data.label, 18, 30, { font: engineTitle, color: WHITE, background: accent })
      p.text(node.data.sub, 18, 51, { font: engineSub, color: withAlpha(WHITE, 0.8), background: accent })
      // A grid of "instances": the quads the GPU draws in one batch.
      const cols = 8
      const rows = 3
      const size = 15
      const gap = 5
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const a = 0.18 + (((c * 7 + r * 13) % 10) / 10) * 0.55
          p.rect(18 + c * (size + gap), 74 + r * (size + gap), size, size, { fill: withAlpha(WHITE, a), radius: 4 })
        }
      }
    },
    lodColor: () => accent,
    handle: (_n, _id, kind) => (kind === 'source' ? { x: ENGINE_W, y: ENGINE_H / 2, side: 'right' } : { x: 0, y: ENGINE_H / 2, side: 'left' }),
  }

  const flow: EdgeRenderer<HeroEdge> = {
    style: (e) => {
      const color = parseColor(e.data.color)
      return {
        color: withAlpha(color, dark ? 0.28 : 0.22),
        width: 2,
        dash: { color, width: 2, length: 7, gap: 9, speed: e.data.speed },
      }
    },
    borderRadius: 14,
  }

  const value = { nodeTypes: { chip, engine } as NodeRenderers, edgeTypes: { default: flow } as EdgeRenderers }
  renderers.set(theme, value)
  return value
}

export function heroGraph(accentColor: string): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const inputs: [string, string, string, IconDef][] = [
    ['nodes', 'FlowNode[]', '#0ea5e9', BRACES],
    ['edges', 'FlowEdge[]', '#14b8a6', SHARE],
    ['renderers', 'measure · draw', '#f59e0b', PEN],
  ]
  const outputs: [string, string, string, string][] = [
    ['react', 'thoth-flow/react', '#149eca', 'R'],
    ['vue', 'thoth-flow/vue', '#42b883', 'V'],
    ['svelte', 'thoth-flow/svelte', '#ff3e00', 'S'],
    ['element', 'thoth-flow/element', '#7b6dff', '</>'],
    ['js', 'thoth-flow', '#f7df1e', 'JS'],
  ]
  const labels: Record<string, string> = {
    nodes: 'Nodes',
    edges: 'Edges',
    renderers: 'Renderers',
    react: 'React',
    vue: 'Vue',
    svelte: 'Svelte',
    element: 'Web component',
    js: 'Plain JS',
  }
  const nodes: FlowNode[] = []
  const edges: HeroEdge[] = []
  const engineY = 0
  nodes.push({ id: 'engine', type: 'engine', position: { x: 250, y: engineY }, data: { label: 'Thoth Flow', sub: 'WebGL2 · Canvas 2D' } })
  inputs.forEach(([id, s, color, ic], i) => {
    nodes.push({ id, type: 'chip', position: { x: 0, y: engineY + ENGINE_H / 2 - CHIP_H / 2 + (i - 1) * 74 }, data: { label: labels[id] ?? id, sub: s, color, icon: ic } })
    edges.push({ id: `${id}-engine`, source: id, target: 'engine', data: { color, speed: 34 } })
  })
  outputs.forEach(([id, s, color, m], i) => {
    nodes.push({ id, type: 'chip', position: { x: 520, y: engineY + ENGINE_H / 2 - CHIP_H / 2 + (i - 2) * 64 }, data: { label: labels[id] ?? id, sub: s, color, mark: m } })
    edges.push({ id: `engine-${id}`, source: 'engine', target: id, data: { color: accentColor, speed: 34 } })
  })
  return { nodes, edges }
}
