import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import type { Translator } from "../i18n.ts";

/** Finds the name of a person. Someone who left is an unknown person, and nobody has an empty name. */
export const nameOf =
  (people: readonly (typeof UserSchema.Type)[], i18n: Translator) =>
  (userId: string | null) =>
    Option.fromNullOr(userId).pipe(
      Option.map((wanted) =>
        Arr.findFirst(people, ({ id }) => id === wanted).pipe(
          Option.map(({ name }) => name),
          Option.getOrElse(() => i18n.text("people.unknown"))
        )
      ),
      Option.getOrElse(() => Str.empty)
    );
