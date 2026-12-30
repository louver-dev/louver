import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  likeTheTab,
  recordAnySession,
  recordSession,
} from "#test/trace/record-session.ts";
import { fewRuns, manyPicks } from "#test/trace/record-world.ts";

describe("the session of a tab", () => {
  it.effect("follows the model through every step", () => {
    const trace = recordSession(
      ...(["edit", "request", "endSession", "request"] as const),
      ...(["hearRefusal", "reply", "hearReply", "moveOn"] as const),
      ...(["reply", "hearReply", "openSignIn", "loseConnection"] as const),
      ...(["comeBack", "reply", "hearReply", "findConnection"] as const),
      ...(["refresh", "openSignIn", "signInAnn", "comeBack"] as const),
      ...(["reply", "hearReply", "leave", "comeBack"] as const),
      ...(["signInBob", "reply", "hearReply", "loadPage"] as const),
      ...(["endSession", "request", "refresh", "hearRefusal"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/tab-session.spock", {
        ...likeTheTab,
        requireAllActions: true,
      })
    );
  });

  it.effect.prop(
    "follows the model, whatever happens",
    manyPicks,
    ({ picks }) =>
      Effect.promise(() =>
        expect(recordAnySession(picks)).toConformTo(
          "spec/tab-session.spock",
          likeTheTab
        )
      ),
    fewRuns
  );
});
