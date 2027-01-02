import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { Subject } from "#dashboard/assistants/subject.ts";

/** What an assistant or a token can do. */
export const LimitedSchema = Schema.Struct({
  limits: AccessLimitsSchema,
  subject: Subject,
});

/** The limits in a form. `replaced` is what a save from this form replaces: what the row said when the form opened, and what the form opened with. */
export const ChangingSchema = Schema.Struct({
  ...LimitedSchema.fields,
  replaced: Schema.Array(AccessLimitsSchema),
});

/** The limits that somebody saved last, for each id of an assistant or a token. */
export const LastSavedSchema = Schema.Record(
  Schema.String,
  Schema.Struct({
    ...Struct.omit(ChangingSchema.fields, ["subject"]),
    loadedAt: Schema.Option(Schema.Finite),
  })
);

const loadedAt = (list: AsyncResult.AsyncResult<unknown, unknown>) =>
  (AsyncResult.isFailure(list)
    ? list.previousSuccess
    : Option.liftPredicate(list, AsyncResult.isSuccess)
  ).pipe(Option.map(({ timestamp }) => timestamp));

/** Adds limits whose save was just answered. `list` is the list around them at this time. */
export const withSaved = (
  lastSaved: typeof LastSavedSchema.Type,
  { limits, replaced, subject }: typeof ChangingSchema.Type,
  list: AsyncResult.AsyncResult<unknown, unknown>
) =>
  Record.set(lastSaved, subject.id, {
    limits,
    replaced,
    loadedAt: loadedAt(list),
  });

/**
 * What a form opens with for the row that somebody `pressed`: the limits of the last save if the list
 * has not loaded since then and the row still says what this save replaced, and otherwise the ones of
 * the row.
 */
export const changingFor = (
  { limits: listed, subject }: typeof LimitedSchema.Type,
  lastSaved: typeof LastSavedSchema.Type,
  list: AsyncResult.AsyncResult<unknown, unknown>
) => {
  const limits = Record.get(lastSaved, subject.id).pipe(
    Option.filter(
      (saved) =>
        Equal.equals(saved.loadedAt, loadedAt(list)) &&
        Arr.contains(saved.replaced, listed)
    ),
    Option.match({ onNone: () => listed, onSome: (saved) => saved.limits })
  );

  return { limits, subject, replaced: [listed, limits] };
};
