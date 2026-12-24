import {
  ExpiryInPast,
  ExpiryTooLate,
} from "@louver/contracts/user/token-expiry";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";

const earlier = Order.min(Order.Date);

/** The longest time that a personal access token works. Without it, a token can work forever. */
export const MaxTokenLifetime = Context.Reference<
  Option.Option<Duration.Duration>
>("@louver/auth/user/max-token-lifetime", { defaultValue: Option.none });

/** What follows from `MaxTokenLifetime`. `checkExpiry` refuses a new token that works too long. `expiryOf` is the time at which a token stops. `cutoff` is the time until which all created tokens have stopped by now. */
export const tokenLifetime = Effect.map(MaxTokenLifetime, (max) => {
  const lastExpiry = (createdAt: Date) =>
    Option.map(max, (duration) =>
      DateTime.fromDateUnsafe(createdAt).pipe(
        DateTime.addDuration(duration),
        DateTime.toDateUtc
      )
    );

  return {
    checkExpiry: Effect.fnUntraced(function* (
      createdAt: Date,
      expiresAt: Option.Option<Date>
    ) {
      const isUsable = Option.match(expiresAt, {
        onNone: () => true,
        onSome: (date) => date > createdAt,
      });

      if (!isUsable) {
        return yield* new ExpiryInPast();
      }

      const missed = Option.filter(lastExpiry(createdAt), (latest) =>
        Option.match(expiresAt, {
          onNone: () => true,
          onSome: (date) => date > latest,
        })
      );

      return yield* Option.match(missed, {
        onNone: () => Effect.void,
        onSome: (latest) => new ExpiryTooLate({ latest }),
      });
    }),

    expiryOf: (createdAt: Date, expiresAt: Option.Option<Date>) =>
      Option.match(lastExpiry(createdAt), {
        onNone: () => expiresAt,
        onSome: (last) =>
          expiresAt.pipe(
            Option.match({
              onNone: () => last,
              onSome: (date) => earlier(date, last),
            }),
            Option.some
          ),
      }),

    cutoff: (now: Date) =>
      Option.map(max, (duration) =>
        DateTime.fromDateUnsafe(now).pipe(
          DateTime.subtractDuration(duration),
          DateTime.toDateUtc
        )
      ),
  };
});
