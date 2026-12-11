import { defineState } from "eve/context";
import { emptyRadarState } from "../../src/radar/collection-types.ts";

// Session-owned state, checkpointed by Eve. Never read/update outside Eve callbacks.
export const radarState = defineState("cryptography-radar.monitor.v1", emptyRadarState);
