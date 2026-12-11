import assert from "node:assert/strict";
import test from "node:test";
import weekly from "../agent/schedules/weekly-research.ts";
import radar from "../agent/channels/radar.ts";

test("weekly schedule sends to the existing monitor at Monday 09:00 UTC-3", async () => {
  assert.equal(weekly.cron, "0 9 * * 1");
  assert.equal(weekly.timezone, "America/Argentina/Cordoba");
  assert.equal(weekly.content, undefined);
  const appAuth = { authenticator: "app", principalId: "eve:app", principalType: "runtime", attributes: {} };
  const tasks = [], sent = [];
  await weekly.run({
    appAuth,
    to(channel, target) {
      assert.equal(channel, radar);
      assert.deepEqual(target, { monitor: "default" });
      return { send(message, options) { sent.push({ message, options }); return Promise.resolve({}); } };
    },
    waitUntil(task) { tasks.push(task); },
  });
  await Promise.all(tasks);
  assert.equal(sent.length, 1);
  assert.equal(tasks.length, 1);
  assert.equal(sent[0].options.auth, appAuth);
  assert.equal(sent[0].options.turnPolicy, "queue");
});
