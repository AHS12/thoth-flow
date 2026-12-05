import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "**/dist/", "**/.astro/", ".svelte-kit/", "**/node_modules/", "website/", "examples/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-unsafe-declaration-merging": "off",
      // The package must stay self-contained: no imports from outside src/.
      "no-restricted-imports": ["error", { patterns: [{ group: ["../../*"], message: "Import only from inside src/." }] }],
    },
  },
);
