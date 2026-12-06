// Renders the social preview image (public/og.png, 1200 x 630) from an SVG template.
// Run from website/: `node scripts/og-image.mjs`. The PNG is committed, so the site build does not need this.
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const W = 1200
const H = 630
const FONT = "'Segoe UI', 'Inter', 'Helvetica Neue', Arial, sans-serif"

// The logo, drawn at 96 px from the same SVG the site header uses.
const logo = readFileSync(new URL('../src/assets/logo.svg', import.meta.url), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace('<svg ', '<svg x="80" y="78" width="96" height="96" ')

// A small workflow drawn the way the canvas draws it: cards joined by bezier edges with arrowheads.
const nodes = [
  { x: 690, y: 250, w: 150, label: 'Install', tone: '#22c55e' },
  { x: 900, y: 150, w: 150, label: 'Lint', tone: '#22c55e' },
  { x: 900, y: 250, w: 150, label: 'Unit tests', tone: '#22c55e' },
  { x: 900, y: 350, w: 150, label: 'E2E tests', tone: '#7b6dff' },
  { x: 690, y: 450, w: 150, label: 'Build', tone: '#b9b1ff' },
  { x: 900, y: 450, w: 150, label: 'Deploy', tone: '#64748b' },
]
const NODE_H = 54
const edge = (a, b) => {
  const sx = a.x + a.w
  const sy = a.y + NODE_H / 2
  const tx = b.x
  const ty = b.y + NODE_H / 2
  const c = Math.max(40, (tx - sx) / 2)
  const tip = `M${tx} ${ty}l-10 -6v12z`
  return `<path d="M${sx} ${sy}C${sx + c} ${sy} ${tx - c} ${ty} ${tx - 9} ${ty}" fill="none" stroke="#8b85c9" stroke-width="2.5"/><path d="${tip}" fill="#8b85c9"/>`
}
const down = (a, b) => {
  const x = a.x + a.w / 2
  return `<path d="M${x} ${a.y + NODE_H}V${b.y - 9}" fill="none" stroke="#8b85c9" stroke-width="2.5"/><path d="M${x} ${b.y}l-6 -10h12z" fill="#8b85c9"/>`
}
const [install, lint, unit, e2e, build, deploy] = nodes
const edges = [edge(install, lint), edge(install, unit), edge(install, e2e), down(install, build), edge(build, deploy)].join('')
const cards = nodes
  .map(
    (n) =>
      `<g><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${NODE_H}" rx="12" fill="#1b1838" stroke="#3b3577" stroke-width="2"/>` +
      `<circle cx="${n.x + 24}" cy="${n.y + NODE_H / 2}" r="8" fill="${n.tone}"/>` +
      `<text x="${n.x + 42}" y="${n.y + NODE_H / 2 + 7}" font-family="${FONT}" font-size="20" font-weight="600" fill="#ece9ff">${n.label}</text></g>`,
  )
  .join('')
// Faint dot grid, like the canvas background.
let dots = ''
for (let x = 620; x < W; x += 30) for (let y = 30; y < H; y += 30) dots += `<circle cx="${x}" cy="${y}" r="1.4" fill="#2c2760"/>`

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1d1850"/>
      <stop offset="1" stop-color="#0b0c18"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  ${dots}
  ${logo}
  <text x="196" y="146" font-family="${FONT}" font-size="64" font-weight="700" fill="#ffffff">Thoth Flow</text>
  <text x="80" y="268" font-family="${FONT}" font-size="44" font-weight="700" fill="#ffffff">Diagrams with thousands</text>
  <text x="80" y="322" font-family="${FONT}" font-size="44" font-weight="700" fill="#ffffff">of nodes, drawn on the <tspan fill="#b9b1ff">GPU</tspan></text>
  <text x="80" y="390" font-family="${FONT}" font-size="25" fill="#c9c5ef">Node editor and diagram canvas with a</text>
  <text x="80" y="424" font-family="${FONT}" font-size="25" fill="#c9c5ef">React Flow-style API. WebGL2, Canvas 2D fallback.</text>
  <text x="80" y="548" font-family="${FONT}" font-size="24" font-weight="600" fill="#ece9ff">React · Vue · Svelte · Web component · JavaScript</text>
  <text x="80" y="584" font-family="${FONT}" font-size="22" fill="#8b85c9">thoth-flow.ahs12.xyz</text>
  ${edges}
  ${cards}
</svg>`

const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer()
writeFileSync(new URL('../public/og.png', import.meta.url), png)
console.log(`public/og.png: ${W} x ${H}, ${(png.length / 1024).toFixed(1)} kB`)
