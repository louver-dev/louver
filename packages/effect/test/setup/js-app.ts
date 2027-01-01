import { createLouver } from "@louver/js";
import type { FlagDatabase } from "@louver/js";
import {
  ForbiddenError,
  InvalidChangeError,
  RulesWouldBeLostError,
} from "@louver/js/errors";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type { createMemory } from "./app.ts";
import type { Call } from "./calls.ts";
import { runCall } from "./calls.ts";

const ErrorOfJs = Schema.Union([
  Schema.instanceOf(ForbiddenError),
  Schema.instanceOf(InvalidChangeError),
  Schema.instanceOf(RulesWouldBeLostError),
]);

/** The same database for `@louver/js`. */
export const forJs = ({
  load,
  save,
}: ReturnType<typeof createMemory>["database"]) =>
  ({
    load: () => Effect.runPromise(load),
    save: (next, change) => Effect.runPromise(save(next, change)),
  }) satisfies FlagDatabase;

/** An app with `@louver/js`, to compare it. `call` returns the result or the error. */
export const createJsApp = ({
  database,
}: Pick<ReturnType<typeof createMemory>, "database">) => {
  const louver = createLouver({ database: forJs(database) });

  return {
    call: (call: typeof Call.Type) =>
      Effect.promise(() =>
        runCall<Promise<unknown>>(
          louver.as({ id: "17", role: call.role }),
          call
        )
      ).pipe(
        Effect.catchDefect((defect) =>
          Schema.decodeUnknownEffect(ErrorOfJs)(defect).pipe(
            Effect.orDie,
            Effect.flatMap(({ message, name }) =>
              Effect.fail({ message, name })
            )
          )
        ),
        Effect.exit
      ),
  };
};
