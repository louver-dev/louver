import type { EnvironmentId } from "@louver/contracts/id";
import type { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { watchChanges } from "#server/watch/watch-changes.ts";

import type { ServedRules } from "./read-ruleset.ts";
import { rulesetReader } from "./read-ruleset.ts";

export class Rulesets extends Context.Service<
  Rulesets,
  {
    /** Emits the current rules and then each newer version. A slow reader gets only the newest version. Do not wait for this stream in a transaction, because it reads only committed changes. */
    readonly changes: (
      environmentId: EnvironmentId
    ) => Stream.Stream<Ruleset, EnvironmentNotFound>;
  }
>()("@louver/server/ruleset/rulesets") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const read = yield* rulesetReader;

      const served = yield* watchChanges({
        isSame: (left: ServedRules, right) => left.id === right.id,
        read,
      });

      return {
        changes: (environmentId) =>
          Stream.map(served(environmentId), ({ ruleset }) => ruleset),
      };
    })
  );
}
