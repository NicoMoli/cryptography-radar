import { defineTool } from "eve/tools";
import { z } from "zod";
import { radarState } from "../lib/radar-state.ts";

export default defineTool({
  description: "Read the last ten published reports in this monitoring session. Also restores their read projection after conversation-history clearing; does not call a model or fetch sources itself.",
  inputSchema: z.object({}).strict(),
  execute() { return (radarState.get().reports ?? []).filter(({ language }) => language === "en"); },
});
