---
"thoth-flow": minor
---

Drawing by hand, with a mouse, pen or finger. Off by default; nothing changes for existing apps.

- **`drawing` option and `onDraw`:** a pen with colour, width, opacity, smoothing and pen pressure. Space, the wheel and two fingers still move the view, and `pointers` picks which devices draw. Works on WebGL2 and Canvas 2D, in React, Vue, Svelte and `<thoth-flow>`.
- **`strokeToNode` and `strokeRenderer`:** a line becomes a node that can be selected, moved, resized, saved, exported and undone.
- **Eraser:** `drawing: { tool: "eraser" }`, or the other end of a pen, removes nodes and edges whose renderer is `erasable`. `onBeforeDelete` is asked first.
- **`hitTest` on node renderers:** for nodes that do not fill their box.
- The core grows from about 55 KB to 59 KB (minified and gzipped).
