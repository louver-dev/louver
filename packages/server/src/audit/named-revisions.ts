import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { mentionedPeople } from "./mentioned-people.ts";

/** Adds the name of the person who saved it to each revision. Nobody has a name who does not exist any more. */
export const namedRevisions = Effect.map(
  mentionedPeople((revisions: readonly { readonly actorId: string | null }[]) =>
    Arr.map(revisions, ({ actorId }) => actorId)
  ),
  (peopleIn) =>
    Effect.fnUntraced(function* <
      Revision extends { readonly actorId: string | null },
    >(revisions: readonly Revision[]) {
      const people = yield* peopleIn(revisions);

      return Arr.map(revisions, (revision) =>
        Arr.findFirst(people, ({ id }) => id === revision.actorId).pipe(
          Option.match({
            onNone: () => revision,
            onSome: ({ name }) => ({ ...revision, actorName: name }),
          })
        )
      );
    })
);
