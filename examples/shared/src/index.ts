/**
 * Demo scenes shared by the examples and the documentation site.
 *
 * The framework examples render the database schema scene in its light
 * theme (`createGraph`, `nodeTypes`, `edgeTypes`), so they can be compared
 * directly. The docs site uses every scene in `SCENES`, in both themes.
 */
import { createSchema, schemaScene } from "./scenes/schema";

export { SCENES, sceneById, type Scene } from "./scenes";
export { PALETTES, type Palette, type ThemeName } from "./theme";
export type { CardData, CardNode } from "./scenes/schema";

export const createGraph = createSchema;
export const { nodeTypes, edgeTypes } = schemaScene.renderers("light");
export const SIZES = schemaScene.sizes;
export { runBench, type BenchPhase, type BenchResult } from "./bench";
