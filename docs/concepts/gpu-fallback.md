---
title: GPU fallback
description: What happens on devices without WebGL2, and how to react.
---

The canvas needs WebGL2. When it cannot start, nothing throws: the component renders an empty area and calls `onError` with the reason. If the GPU drops the context later (a driver reset, for example) and it does not come back within a few seconds, `onError` is called too.

## Checking ahead of time

`detectGpuSupport()` tells you before you mount anything:

```ts
import { detectGpuSupport } from 'thoth-flow'

const gpu = detectGpuSupport()
// { available: boolean, reason: 'ok' | 'no-webgl2' | 'software-renderer', renderer: string }
```

`software-renderer` means WebGL works but is emulated on the CPU (SwiftShader, llvmpipe, WARP). It runs, but large graphs will be slow. ThothBlueprint uses this check to fall back to its XY Flow canvas on such devices.

## Typical pattern

```tsx
const [failed, setFailed] = useState(!detectGpuSupport().available)

return failed ? <MyFallback /> : <ThothFlow {...props} onError={() => setFailed(true)} />
```
