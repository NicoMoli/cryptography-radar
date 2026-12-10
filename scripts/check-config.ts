import { createConfigurationSnapshot } from "../src/radar/configuration.ts";
import { radarConfiguration } from "../src/radar/projects.ts";

const snapshot = createConfigurationSnapshot(radarConfiguration);
console.log("Configuration valid (no network requests or research performed).");
console.log(`Configuration hash: ${snapshot.hash}`);
for (const project of snapshot.projects) {
  console.log(`${project.name}: ${project.sources.length} sources — ${project.focus}`);
}
console.log(`HTTP request budget: ${snapshot.limits.maxRequests}`);
