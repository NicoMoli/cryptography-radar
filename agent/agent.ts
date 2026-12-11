import { defineAgent } from "eve";
import { validateConfiguration } from "../src/radar/configuration.ts";
import { radarConfiguration } from "../src/radar/projects.ts";

validateConfiguration(radarConfiguration);

export default defineAgent({
  model: "openai/gpt-5.5",
  reasoning: "medium",
  defaultTools: false,
  limits: { sessionTimeoutMs: false },
});
