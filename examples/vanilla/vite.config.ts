import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Two pages: the shared demo (index.html) and the renderer fallback check (fallback.html).
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        fallback: fileURLToPath(new URL("./fallback.html", import.meta.url)),
      },
    },
  },
});
