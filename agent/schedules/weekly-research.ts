import { defineSchedule } from "eve/schedules";
import radar from "../channels/radar.ts";

export default defineSchedule({
  cron: "0 9 * * 1",
  timezone: "America/Argentina/Cordoba",
  async run({ to, waitUntil, appAuth }) {
    // The channel resolves the existing queued monitor; do not create a fresh session.
    waitUntil(to(radar, { monitor: "default" }).send("Run the weekly official-source research and publish the English report.", {
      auth: appAuth,
      turnPolicy: "queue",
    }));
  },
});
