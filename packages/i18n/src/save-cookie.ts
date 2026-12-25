import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";

const maxAge = Duration.fromInputUnsafe("365 days");

class CookieNotSaved extends Schema.TaggedError<
  CookieNotSaved,
  { readonly brand: unique symbol }
>()("CookieNotSaved", { cause: Schema.Defect() }) {}

/**
 * Remembers a choice of the visitor for a year, so that the server renders the next page with it.
 *
 * A browser that refuses cookies keeps the choice until the next page load.
 */
export const SaveCookie = Command.make(
  "SaveCookie",
  { args: { name: Schema.String, value: Schema.String } },
  ({ name, value }) =>
    Fn.pipe(
      Clock.currentTimeMillis,
      Effect.flatMap((now) =>
        Effect.tryPromise({
          catch: (cause) => new CookieNotSaved({ cause }),
          try: () =>
            cookieStore.set({
              name,
              value,
              expires: now + Duration.toMillis(maxAge),
              path: "/",
              sameSite: "lax",
            }),
        })
      ),
      Effect.ignore,
      Effect.as(Component.noop)
    )
);
