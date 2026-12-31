import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { growingWaits } from "./growing-waits.ts";
import { untilHidden, untilVisible } from "./visibility.ts";

const isLost = Schema.is(UiRpc.UiRpcError);

const isVersion = Schema.is(LiveFlagsSchema.cases.ProjectChanged);

const endAfterFirst = <A, E, R>(connection: Stream.Stream<A, E, R>) =>
  Ref.make(false).pipe(
    Effect.map((hasSent) =>
      connection.pipe(
        Stream.onFirst(() => Ref.set(hasSent, true)),
        Stream.catchIf(Predicate.not(isLost), (reason) =>
          Ref.get(hasSent).pipe(
            Effect.map((isOpen) =>
              isOpen ? Stream.empty : Stream.fail(reason)
            ),
            Stream.unwrap
          )
        )
      )
    ),
    Stream.unwrap
  );

const keepConnected = <E>(
  connection: Stream.Stream<
    typeof ForgottenSchema.Type | typeof LiveFlagsSchema.Type,
    E | UiRpc.UiRpcError
  >
) =>
  connection.pipe(
    endAfterFirst,
    Stream.repeat(Schedule.spaced("1 second")),
    Stream.tapError((reason) =>
      isLost(reason) ? Query.reconnecting : Effect.void
    ),
    Stream.retry(
      growingWaits.pipe(
        Schedule.while(({ input }: { readonly input: unknown }) =>
          Effect.succeed(isLost(input))
        )
      )
    ),
    Stream.filter(isVersion),
    Stream.map(({ version }) => ({ version }))
  );

/**
 * Follows the version of a project over `connection`, for a `Query.StreamService`. The version comes at
 * the start and after each change. The first element comes before the connection is there and has no
 * version, so that a page can say that it does not get one.
 *
 * It is connected while the page is visible, and connects again after a normal end and after an error.
 * It fails if the server refuses a new connection. An error of the server on an open connection is only
 * its end here, because the same person can sign in again. `SessionNews` tells when the server refused
 * somebody.
 */
export const followVersion = <E>(
  connection: Parameters<typeof keepConnected<E>>[0]
) =>
  Effect.map(Query.Visibility, (visibility) =>
    untilVisible(visibility).pipe(
      Effect.as(
        Stream.interruptWhen(keepConnected(connection), untilHidden(visibility))
      ),
      Stream.unwrap,
      Stream.forever,
      Stream.prepend([{}])
    )
  ).pipe(Stream.unwrap);
