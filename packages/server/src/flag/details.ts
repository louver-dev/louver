import { FlagDetailsSchema } from "@louver/contracts/flag/flag";
import type { ProjectId } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { mostVariants } from "@louver/core/saved/limits";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";

import { issuesOf } from "#server/input/issues.ts";

import { requireMaintainer } from "./maintainer.ts";

const decode = Schema.decodeEffect(FlagDetailsSchema, { errors: "all" });

/** Checks the new details of a flag. The maintainer that the flag has now can stay, even after they left the project. A flag that already has more than 50 variants can keep them. */
export const decodeDetails = Effect.fnUntraced(function* (
  projectId: ProjectId,
  details: typeof FlagDetailsSchema.Type,
  current?: Pick<typeof FlagDetailsSchema.Type, "maintainerId" | "variants">
) {
  const decoded = yield* Effect.mapError(
    decode(details),
    (invalid) => new InvalidFlag({ issues: issuesOf(invalid) })
  );

  const most = mostVariants(current?.variants.length ?? 0);

  if (decoded.variants.length > most) {
    return yield* new InvalidFlag({
      issues: [
        {
          message: `This flag can have at most ${most} variants`,
          path: ["variants"],
        },
      ],
    });
  }

  if (decoded.maintainerId !== current?.maintainerId) {
    yield* requireMaintainer(projectId, decoded);
  }

  return decoded;
});

/** Tells if the SDKs get the same rules for both. They never get names, tags, or maintainers. */
export const servesTheSame = (
  left: typeof FlagDetailsSchema.Type,
  right: typeof FlagDetailsSchema.Type
) =>
  left.clientSide === right.clientSide &&
  Equal.equals(left.variants, right.variants) &&
  Equal.equals(left.defaultVariants, right.defaultVariants);
