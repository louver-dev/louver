import { FlagDetailsSchema } from "@louver/contracts/flag/flag";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";

import { issuesOf } from "./issues.ts";

const decode = Schema.decodeEffect(FlagDetailsSchema, { errors: "all" });

export const decodeDetails = (details: typeof FlagDetailsSchema.Type) =>
  Effect.mapError(
    decode(details),
    (invalid) => new InvalidFlag({ issues: issuesOf(invalid) })
  );

/** Tells if the SDKs get the same rules for both. They never get names, tags, or maintainers. */
export const servesTheSame = (
  left: typeof FlagDetailsSchema.Type,
  right: typeof FlagDetailsSchema.Type
) =>
  left.clientSide === right.clientSide &&
  Equal.equals(left.variants, right.variants) &&
  Equal.equals(left.defaultVariants, right.defaultVariants);
