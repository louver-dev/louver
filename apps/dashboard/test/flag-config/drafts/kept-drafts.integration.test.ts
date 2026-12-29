import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  likeTheBrowser,
  recordAnyTabs,
  recordTabs,
} from "../../trace/record-tabs.ts";

describe("the drafts in a browser with two tabs", () => {
  it.effect("follow the model, with every kind of step", () => {
    const trace = recordTabs(
      ...(["signInLeftAnn", "editLeftRules", "openRight"] as const),
      ...(["editRightSwitch", "hearLeft", "finishLeft", "hearRight"] as const),
      ...(["editRightRules", "closeRight", "hearLeft"] as const),
      ...(["endSession", "signInRightBob", "turnAwayLeft"] as const),
      ...(["editRightRules", "signOutRight"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/stored-drafts.spock", {
        ...likeTheBrowser,
        requireAllActions: true,
      })
    );
  });

  it.effect.prop(
    "follow the model, whatever happens",
    {
      picks: Schema.Array(Schema.Natural).check(
        Schema.isMinLength(120),
        Schema.isMaxLength(240)
      ),
    },
    ({ picks }) =>
      Effect.promise(() =>
        expect(recordAnyTabs(picks)).toConformTo(
          "spec/stored-drafts.spock",
          likeTheBrowser
        )
      ),
    { arbitrary: { concurrency: 2, runs: 10 }, timeout: 60_000 }
  );
});
