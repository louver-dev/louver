import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as Subscription from "effect/ui/Subscription";

import { AppRoute } from "#dashboard/routes.ts";
import { removeMatching } from "#dashboard/session/browser-storage.ts";

const lifetime = Duration.fromInputUnsafe("30 days");

const installation = () => `louver:draft:${AppRoute.Home.href()}:`;

const ChangeSchema = Schema.Struct({ changedAt: Schema.DateTimeUtc }).pipe(
  Schema.toCodecJson,
  Schema.fromJsonString
);

/** Under which keys the browser keeps drafts in this installation. After `own` comes the name of the place. */
export const keysOf = (owner: string) => {
  const own = `${installation()}${owner}:`;

  return {
    isOfOthers: (key: string) =>
      Str.startsWith(installation())(key) && !Str.startsWith(own)(key),
    own,
  };
};

/** Whether somebody changed the draft in the last 30 days. */
export const isRecent = (
  { changedAt }: typeof ChangeSchema.Type,
  now: DateTime.Utc
) => changedAt.pipe(DateTime.distance(now), Duration.isLessThan(lifetime));

/** Removes the drafts of all people that nobody has changed for 30 days, and those without a date that this version can read. It needs no sign-in, because a person who was removed never signs in again. */
export const forgetOldDrafts = Subscription.make(
  "ForgetOldDrafts",
  DateTime.now.pipe(
    Effect.flatMap((now) =>
      removeMatching(
        ({ key, text }) =>
          Str.startsWith(installation())(key) &&
          !Option.exists(Schema.decodeOption(ChangeSchema)(text), (change) =>
            isRecent(change, now)
          )
      )
    ),
    Stream.fromEffectDrain
  )
);
