import type { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import type { OtherUserSchema } from "@louver/contracts/user/listed-user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** Finds the name of a person. Someone who left is an unknown person, and nobody has an empty name. */
export const nameOf =
  (people: readonly (typeof OtherUserSchema.Type)[], i18n: Translator) =>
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

/** Finds the name of a segment. One that is not there has only its key. */
export const segmentNameOf =
  (
    segments: readonly Pick<typeof ProjectSegmentSchema.Type, "key" | "name">[]
  ) =>
  (key: string) =>
    Arr.findFirst(segments, (segment) => segment.key === key).pipe(
      Option.map(({ name }) => name),
      Option.getOrElse(() => key)
    );
