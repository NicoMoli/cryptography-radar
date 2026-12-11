import assert from "node:assert/strict";
import test from "node:test";
import readWatchlist from "../agent/tools/read_watchlist.ts";

test("watchlist tool returns configuration and implemented analysis capabilities", async () => {
  const result = await readWatchlist.execute({});
  assert.deepEqual(result.configuration.projects.map(({ id }) => id), ["aztec", "zama"]);
  assert.deepEqual(result.capabilities, {
    readWatchlist: true,
    liveResearch: true,
    collectOfficialSources: true,
    collectionHistory: true,
    savedReports: true,
    scheduledResearch: false,
  });
  assert.doesNotThrow(() => JSON.stringify(result));
});
