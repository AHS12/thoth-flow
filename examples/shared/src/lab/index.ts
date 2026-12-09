/**
 * The Thoth Flow performance lab: seeded datasets, a scenario matrix, an in-page
 * runner and report helpers. Used by `examples/lab`, the website's Benchmarks page
 * and `pnpm bench`, so every one of them measures the same thing.
 */
export { buildDataset, type Dataset, type DatasetId } from "./datasets";
export { GROUPS, QUICK, SCENARIOS, type Scenario, type ScenarioKind } from "./scenarios";
export {
  describeEnvironment,
  measureFrameRate,
  runScenario,
  runScenarios,
  type PhaseResult,
  type Percentiles,
  type RunEnvironment,
  type RunOptions,
  type ScenarioResult,
} from "./runner";
export { refreshRateOf, summarize, toMarkdown, type LabReport, type SummaryRow } from "./report";
