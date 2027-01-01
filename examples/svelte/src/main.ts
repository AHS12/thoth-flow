import { mount } from "svelte";
import "@examples/shared/demo.css";
import { featureFromUrl } from "@examples/shared/features";
import App from "./App.svelte";
import Features from "./Features.svelte";

// `?feature=shapes` (or images, states, routes, spacing) opens a feature board instead of the demo.
const feature = featureFromUrl();
const target = document.getElementById("app")!;

if (feature) mount(Features, { target, props: feature });
else mount(App, { target });
