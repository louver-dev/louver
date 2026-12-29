import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import { browserAt } from "../../setup/browser.ts";
import { earlyLoads } from "../../setup/component-stories.ts";
import { signedQuery } from "../../setup/louver/consent.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";

it.effect("the next page loads before a person signs in", () =>
  Effect.gen(function* () {
    const loads = yield* earlyLoads();

    assert.strictEqual(loads, 1);
  }).pipe(Effect.provide(browserAt("/sign-in")))
);

it.effect(
  "the next page does not load for a person whom an assistant sent",
  () =>
    Effect.gen(function* () {
      const loads = yield* earlyLoads();

      assert.strictEqual(loads, 0);
    }).pipe(Effect.provide(browserAt(`/sign-in?${signedQuery}`)))
);

it.effect(
  "the next page does not load at an address where nobody can sign in",
  () =>
    Effect.gen(function* () {
      const loads = yield* earlyLoads(
        Option.some("https://louver.example/sign-in")
      );

      assert.strictEqual(loads, 0);
    }).pipe(Effect.provide(browserAt("/sign-in")))
);

it.effect("the next page does not load before the form shows", () =>
  Effect.gen(function* () {
    const mood = yield* ServerMood;

    yield* Ref.set(mood, "late");

    const loads = yield* earlyLoads();

    assert.strictEqual(loads, 0);
  }).pipe(Effect.provide(browserAt("/sign-in")))
);
