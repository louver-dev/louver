import { Schema } from "effect";

import { isStorable } from "#contracts/text.ts";

export const UserIdSchema = Schema.NonEmptyString.check(isStorable).pipe(
  Schema.brand("UserId")
);

/** An app with its own users brings their ids, so this can be any text. */
export type UserId = typeof UserIdSchema.Type;
