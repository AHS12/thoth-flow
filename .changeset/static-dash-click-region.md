---
"thoth-flow": patch
---

- **Static dashed edges.** `EdgeStyle.strokeDasharray: [dash, gap]` (flow units, like SVG `stroke-dasharray`) draws
  an edge as a fixed dashed line on WebGL2 and Canvas 2D and in `toPng()` / `toSvg()`. Unlike the marching
  `dash` overlay it never keeps the canvas redrawing. Arrowheads stay solid; the marching overlay still works on top.
- **Region on node clicks.** `onNodeClick`, `onNodeDoubleClick` and `onNodeContextMenu` get a third argument,
  `{ x, y, region }`, the same info as the hover callbacks, taken where the press landed (works for touch and pen
  taps with no prior hover). Forwarded by the React, Vue, Svelte and web component wrappers (`event.detail.info`).
- Dash ends of the marching `dash` overlay are now anti-aliased instead of snapping on and off per pixel.
- Text on rotated nodes uses the greyscale glyph mask instead of subpixel (LCD) anti-aliasing, which only lines up
  on an unrotated screen and showed colour fringes when turned.
