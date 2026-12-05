import { mindmapScene } from "./mindmap";
import { orgScene } from "./org";
import { schemaScene } from "./schema";
import { workflowScene } from "./workflow";
import type { Scene } from "./types";

export type { Scene } from "./types";
export const SCENES: readonly Scene[] = [workflowScene, schemaScene, orgScene, mindmapScene];
export const sceneById = (id: string): Scene => SCENES.find((s) => s.id === id) ?? schemaScene;
