import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { Subject } from "#dashboard/assistants/subject.ts";

/** What an assistant or a token can do. */
export const LimitedSchema = Schema.Struct({
  limits: AccessLimitsSchema,
  subject: Subject,
});

/** The limits in a form. `replaced` is what a save from this form replaces: what the row said when the form opened, what the form opened with, and what was saved from it since. */
export const ChangingSchema = Schema.Struct({
  ...LimitedSchema.fields,
  replaced: Schema.Array(AccessLimitsSchema),
});

/** Limits that somebody saved, and when the browser sent them and got the answer, in milliseconds. */
export const SavedSchema = Schema.Struct({
  ...ChangingSchema.fields,
  answeredAt: Schema.Finite,
  sentAt: Schema.Finite,
});

/** The last save for each id of an assistant or a token. `shownAt` is when the rows arrived that the page showed at the answer. */
export const LastSavedSchema = Schema.Record(
  Schema.String,
  Schema.Struct({ ...SavedSchema.fields, shownAt: Schema.Finite })
);

/**
 * Keeps a save whose answer came while the page showed rows that arrived at `shownAt`. A form about the
 * same subject can still be open. The next save from it also replaces what was `saved` now.
 */
export const withSaved = (
  {
    changing,
    lastSaved,
  }: {
    readonly changing: Option.Option<typeof ChangingSchema.Type>;
    readonly lastSaved: typeof LastSavedSchema.Type;
  },
  saved: typeof SavedSchema.Type,
  shownAt: number
) => ({
  changing: Option.map(changing, (form) =>
    form.subject.id === saved.subject.id
      ? { ...form, replaced: Arr.append(form.replaced, saved.limits) }
      : form
  ),
  lastSaved: Record.set(lastSaved, saved.subject.id, { ...saved, shownAt }),
});

/**
 * What a form opens with for the row that somebody `pressed`, which arrived at `loadedAt`. A row from
 * before the last save is old, so the form opens with what was saved. Nobody knows the order if the
 * row arrived during the save, or if the page showed it at the answer: the first rows have the time
 * of the server, whose clock can differ. Then the row is old if it still says what the save
 * replaced. Every other row is newer than the save.
 */
export const changingFor = (
  { limits: listed, subject }: typeof LimitedSchema.Type,
  lastSaved: typeof LastSavedSchema.Type,
  loadedAt: number
) => {
  const limits = Record.get(lastSaved, subject.id).pipe(
    Option.filter(
      ({ answeredAt, replaced, sentAt, shownAt }) =>
        loadedAt < sentAt ||
        ((loadedAt <= answeredAt || loadedAt === shownAt) &&
          Arr.contains(replaced, listed))
    ),
    Option.match({ onNone: () => listed, onSome: (saved) => saved.limits })
  );

  return { limits, subject, replaced: [listed, limits] };
};
