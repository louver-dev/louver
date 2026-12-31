import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import {
  KeptDraftsSchema,
  wantsSame,
} from "#dashboard/flag-config/drafts/kept-drafts.ts";
import { AppRoute } from "#dashboard/routes.ts";

const { value: StoredDraftSchema } = KeptDraftsSchema.fields.stored;

const RecordSchema = Schema.Struct({
  ...StoredDraftSchema.fields,
  changedAt: Schema.DateTimeUtc,
  isMissing: Schema.optionalKey(Schema.Boolean),
}).pipe(Schema.toCodecJson, Schema.fromJsonString);

const lifetime = Duration.fromInputUnsafe("30 days");

/** Under which keys the browser keeps drafts in this installation. After `own` comes the name of the place. */
export const keysOf = (owner: string) => {
  const installation = `louver:draft:${AppRoute.Home.href()}:`;
  const own = `${installation}${owner}:`;

  return {
    isOfOthers: (key: string) =>
      Str.startsWith(installation)(key) && !Str.startsWith(own)(key),
    own,
  };
};

/** The draft in the `text` that the browser keeps, or nothing if this version cannot read it or nobody has changed it for 30 days. */
export const readDraft = (text: string, now: DateTime.Utc) =>
  Schema.decodeOption(RecordSchema)(text).pipe(
    Option.filter(({ changedAt }) =>
      changedAt.pipe(DateTime.distance(now), Duration.isLessThan(lifetime))
    ),
    Option.map(Struct.omit(["changedAt", "isMissing"]))
  );

/**
 * The text that the browser keeps for a draft. It has `isMissing: false`, because a tab of an earlier
 * version removes a draft without it. Nobody has to believe it: such a tab can also write `true` for a
 * flag that exists.
 */
export const writtenDraft = (
  draft: typeof StoredDraftSchema.Type,
  changedAt: DateTime.Utc
) =>
  Schema.encodeOption(RecordSchema)({ ...draft, changedAt, isMissing: false });

/** What a person gives up with a sign-out: the `drafts` that the tab had when they pressed the button, and when that was. */
export const SignOutSchema = Schema.Struct({
  drafts: KeptDraftsSchema.fields.stored,
  startedAt: Schema.DateTimeUtc,
});

const survives = (
  text: string,
  draft: Option.Option<typeof StoredDraftSchema.Type>,
  { startedAt }: typeof SignOutSchema.Type
) =>
  Option.exists(
    Schema.decodeOption(RecordSchema)(text),
    (known) =>
      DateTime.isGreaterThan(known.changedAt, startedAt) &&
      !wantsSame(Option.some(known), draft)
  );

/**
 * Whether the browser forgets the `text` under this `key` when the session of the `owner` is over. With
 * a `signOut`, it only keeps what another tab has changed since then, if that wants something else than
 * the person gave up. It never keeps a text that this version cannot read.
 */
export const isForgotten = (
  { key, text }: { readonly key: string; readonly text: string },
  {
    owner,
    signOut,
  }: {
    readonly owner: string;
    readonly signOut: Option.Option<typeof SignOutSchema.Type>;
  }
) => {
  const { own } = keysOf(owner);

  return (
    Str.startsWith(own)(key) &&
    !Option.exists(signOut, (given) =>
      survives(text, Rec.get(given.drafts, Str.slice(own.length)(key)), given)
    )
  );
};
