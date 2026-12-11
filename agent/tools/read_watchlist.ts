import { defineTool } from "eve/tools";
import { z } from "zod";
import { createConfigurationSnapshot } from "../../src/radar/configuration.ts";
import { radarConfiguration } from "../../src/radar/projects.ts";

export default defineTool({
  description:
    "Read the configured privacy-project watchlist and run limits. " +
    "This does not fetch sources, perform research or save a report.",
  inputSchema: z.object({}).strict(),
  execute() {
    return {
      configuration: createConfigurationSnapshot(radarConfiguration),
      capabilities: {
        readWatchlist: true,
        liveResearch: true,
        collectOfficialSources: true,
        collectionHistory: true,
        savedReports: true,
        scheduledResearch: false,
      },
    };
  },
});
