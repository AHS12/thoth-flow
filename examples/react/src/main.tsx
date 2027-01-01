import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@examples/shared/demo.css";
import { featureFromUrl } from "@examples/shared/features";
import { App } from "./App";
import { Features } from "./Features";

// `?feature=shapes` (or images, states, routes, spacing) opens a feature board instead of the demo.
const feature = featureFromUrl();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {feature ? <Features {...feature} /> : <App />}
  </StrictMode>,
);
