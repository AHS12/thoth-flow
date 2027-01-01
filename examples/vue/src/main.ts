import { createApp } from "vue";
import "@examples/shared/demo.css";
import { featureFromUrl } from "@examples/shared/features";
import App from "./App.vue";
import Features from "./Features.vue";

// `?feature=shapes` (or images, states, routes, spacing) opens a feature board instead of the demo.
const feature = featureFromUrl();

(feature ? createApp(Features, feature) : createApp(App)).mount("#app");
