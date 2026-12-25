import * as Effect from "effect/Effect";

import { FindAddress } from "../../src/components/copy/find-address.ts";
import { openApp } from "./browser.ts";

const openWith = (address: string) =>
  Effect.tap(openApp, (app) =>
    app.mounted(FindAddress, `https://louver.example${address}`)
  );

/** Opens the page of the assistants, for a browser that is at its address. */
export const openAssistants = openWith("/louver/mcp");

/** Opens the page of the users, for a browser that is at its address. */
export const openUsers = openWith("/set-password");
