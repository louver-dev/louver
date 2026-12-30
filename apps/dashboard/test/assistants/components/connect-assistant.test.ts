import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openAssistants } from "#test/setup/browser.ts";

layer(browserAt("/assistants", { isSignedIn: true }))(
  "ConnectAssistant",
  (it) => {
    it.effect("shows Claude Code the way in without a token", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;

        yield* app
          .expect(HtmlLocator.label("Claude Code"))
          .toHaveValue(
            "claude mcp add --transport http louver https://louver.example/louver/mcp"
          );

        yield* app
          .expect(HtmlLocator.label("Then sign in with Claude Code"))
          .toHaveValue("claude mcp login louver");
      })
    );
  }
);
