import type { EnvironmentId } from "@louver/contracts/id";
import type { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import type * as Stream from "effect/Stream";

import { rulesetReader } from "./read-ruleset.ts";
import { watchEnvironments } from "./watch-environments.ts";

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

      const changes = yield* watchEnvironments({
        isSame: (left: Ruleset, right) => Equal.equals(left, right),
        read,
      });

      return { changes };
    })
  );
}
