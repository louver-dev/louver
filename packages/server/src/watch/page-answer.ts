import { SameSchema } from "@louver/contracts/list/answer";
import * as Effect from "effect/Effect";
import type * as Schema from "effect/Schema";

import { digestMaker } from "./digest.ts";

/** Makes the answer for a caller who may have asked before: the page with the digest of what it shows, or only `Same` if the caller has the page with this digest. */
export const pageAnswerMaker = Effect.map(
  digestMaker,
  (makeDigest) =>
    <Shown extends object, Encoded>(
      ShownSchema: Schema.Codec<Shown, Encoded>
    ) => {
      const digestOf = makeDigest(ShownSchema);

      return Effect.fnUntraced(function* (
        shown: Shown,
        known: string | undefined
      ) {
        const digest = yield* digestOf(shown);

        return digest === known
          ? SameSchema.make({})
          : { ...shown, _tag: "Page" as const, digest };
      });
    }
);
