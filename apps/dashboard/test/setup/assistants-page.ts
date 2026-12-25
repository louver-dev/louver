import * as Effect from "effect/Effect";

import { FindAddress } from "../../src/components/copy/find-address.ts";
import { openApp } from "./browser.ts";

/** Opens the page of the assistants, for a browser that is at its address. */
export const openAssistants = Effect.tap(openApp, (app) =>
  app.mounted(FindAddress, "https://louver.example/louver/mcp")
);
