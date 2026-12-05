---
title: Writing your own wrapper
description: Wrap mount() for a framework that has no built-in component.
---

Every built-in component is a thin layer over `mount()`. A wrapper for another framework (Solid, Qwik, Preact without compat, ...) needs to do four things.

```ts
import { mount, type FlowHandle, type FlowOptions } from 'thoth-flow'
```

1. **Mount once, when the container is in the DOM.** `mount(container, options)` creates the canvas inside `container` and returns a handle. The container needs a size.

2. **Forward changed options with `update()`.** Pass only what changed, or everything: `update` skips values that are the same reference as before. Do not re-mount on option changes; that throws away the GPU state.

   ```ts
   handle.update({ nodes, edges })
   ```

3. **Keep callbacks current without re-mounting.** Pass callbacks that look up the latest handler from your component, as the React wrapper does with a ref, or call `update({ onNodesChange })` when a handler changes.

4. **Destroy on unmount.** `handle.destroy()` stops drawing, frees GPU memory and removes the elements it created.

To forward everything without listing it by hand, loop over the exported key lists: `FLOW_OPTION_KEYS` for options and `FLOW_CALLBACK_KEYS` for callbacks. The built-in wrappers do exactly that, so a new option reaches every framework at once.

```ts
import { FLOW_OPTION_KEYS } from 'thoth-flow'

const next: Partial<FlowOptions> = {}
for (const key of FLOW_OPTION_KEYS) next[key] = props[key]
handle.update(next)
```

For children, put screen-space content into `handle.overlay` and flow-space content into `handle.viewportLayer`, using your framework's portal mechanism.

## Example: Solid

```tsx
import { onCleanup, onMount, createEffect } from 'solid-js'
import { mount, type FlowHandle, type FlowOptions } from 'thoth-flow'

export function ThothFlow(props: FlowOptions) {
  let container!: HTMLDivElement
  let handle: FlowHandle | undefined

  onMount(() => {
    handle = mount(container, {
      ...props,
      onNodesChange: (changes) => props.onNodesChange?.(changes),
      onConnect: (connection) => props.onConnect?.(connection),
    })
  })
  createEffect(() => handle?.update({ nodes: props.nodes, edges: props.edges }))
  onCleanup(() => handle?.destroy())

  return <div ref={container} style={{ width: '100%', height: '100%' }} />
}
```

The React wrapper in the [source](https://github.com/AHS12/thoth-flow/blob/main/src/react/index.tsx) is a complete reference, at about 200 lines.
