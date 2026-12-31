import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import type { ProjectId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Equivalence from "effect/Equivalence";
import * as Fiber from "effect/Fiber";
import * as Predicate from "effect/Predicate";
import * as Queue from "effect/Queue";
import * as Record from "effect/Record";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import type { Forgotten, LiveEvent, Parts, Question } from "./live-server.ts";

/** An event that says something new. A sign of life says only that the connection is there. */
export type LiveNews = Exclude<LiveEvent, { readonly _tag: "SignOfLife" }>;

type News = LiveNews | UiRpc.UiRpcError;

interface Follower<E> extends Question {
  readonly news: Queue.Queue<News, E>;
  readonly version: Ref.Ref<string | undefined>;
}

type Followers<E> = readonly Follower<E | Forgotten | UiRpc.UiRpcError>[];

type ProjectFollowers<E> = Arr.NonEmptyReadonlyArray<
  Follower<E | Forgotten | UiRpc.UiRpcError>
>;

const followedParts = <E>(followers: Followers<E>) =>
  Effect.forEach(
    Arr.dedupe(Arr.map(followers, ({ part }) => part)),
    (part) =>
      Effect.forEach(
        Arr.filter(followers, (follower) => follower.part === part),
        ({ version }) => Ref.get(version),
        { concurrency: 1 }
      ).pipe(
        Effect.map(Arr.dedupe),
        Effect.map(([version, ...others]) =>
          version === undefined || Arr.isArrayNonEmpty(others)
            ? { part }
            : { part, version }
        )
      ),
    { concurrency: 1 }
  );

const tellEach = <E, B>(
  followers: Effect.Effect<Followers<E>>,
  tell: (follower: Followers<E>[number]) => Effect.Effect<B>
) =>
  Effect.flatMap(
    followers,
    Effect.forEach(tell, { concurrency: 1, discard: true })
  );

const partOf = {
  Changed: "flags",
  ProjectChanged: "project",
  SegmentsChanged: "segments",
  SegmentsSnapshot: "segments",
  Snapshot: "flags",
} satisfies Record<LiveNews["_tag"], Question["part"]>;

export const isForgotten = Schema.is(ForgottenSchema);

const forget = <E>(
  followers: Effect.Effect<Followers<E>>,
  forgotten: Forgotten
) =>
  tellEach(followers, ({ news, part }) =>
    part === forgotten.part ? Queue.fail(news, forgotten) : Effect.void
  );

const isSignOfLife = Schema.is(LiveFlagsSchema.cases.SignOfLife);

const deliver = <E>(followers: Effect.Effect<Followers<E>>, event: LiveEvent) =>
  isSignOfLife(event)
    ? Effect.void
    : tellEach(followers, ({ news, part, version }) =>
        part === partOf[event._tag]
          ? Queue.offer(news, event).pipe(
              Effect.andThen(Ref.set(version, event.version)),
              Effect.uninterruptible
            )
          : Effect.void
      );

const tellLost = <E>(
  followers: Effect.Effect<Followers<E>>,
  reason: UiRpc.UiRpcError
) => tellEach(followers, ({ news }) => Queue.offer(news, reason));

const isListWithout =
  <E>(current: Followers<E>) =>
  ({ part }: Followers<E>[number]) =>
    part !== "project" &&
    !Arr.some(current, (follower) => follower.part === part);

const canGoOn = <E>(current: Followers<E>, connected: Followers<E>) =>
  Arr.isReadonlyArrayNonEmpty(current) &&
  Arr.every(current, (follower) => connected.includes(follower)) &&
  !Arr.some(connected, isListWithout(current));

const isLost = Schema.is(UiRpc.UiRpcError);

/** Waits about a second at first, and later about 30 seconds each time. Each page waits a little longer or shorter, so that not all come back in the same moment. The waits are whole milliseconds, like the timers of a browser. */
export const growingWaits = Schedule.min([
  Schedule.exponential("1 second"),
  Schedule.spaced("30 seconds"),
]).pipe(
  Schedule.jittered,
  Schedule.modifyDelay(({ duration }) =>
    Effect.succeed(Duration.millis(Math.round(Duration.toMillis(duration))))
  )
);

/** Tries again after `growingWaits` as long as the connection is lost. */
export const whileLost = growingWaits.pipe(
  Schedule.while(({ input }: { readonly input: unknown }) =>
    Effect.succeed(isLost(input))
  )
);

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
  connect: (
    parts: Parts
  ) => Stream.Stream<Forgotten | LiveEvent, E | UiRpc.UiRpcError>,
  followers: Effect.Effect<Followers<E>>
) =>
  followers.pipe(
    Effect.flatMap(followedParts),
    Effect.map(connect),
    Stream.unwrap,
    Stream.tap((event) =>
      isForgotten(event) ? forget(followers, event) : deliver(followers, event)
    ),
    endAfterFirst,
    Stream.repeat(Schedule.spaced("1 second")),
    Stream.tapError((reason) =>
      isLost(reason) ? tellLost(followers, reason) : Effect.void
    ),
    Stream.retry(whileLost),
    Stream.runDrain,
    Effect.catchCause((cause) =>
      tellEach(followers, ({ news }) => Queue.failCause(news, cause))
    )
  );

/**
 * Follows parts of projects, for a `Query.StreamService`. All parts of a project that somebody
 * follows at the same time come over one connection. `version` is what the page already has of the
 * part, so that the server sends only the rest. Each project has a connection of its own, which ends
 * when nobody follows the project any more. Every new connection asks only for the parts that
 * somebody follows then. When nobody follows a list any more, there is a new connection at once,
 * because the server would go on to send the list.
 *
 * It is connected while the page is visible, and connects again after a normal end and after an
 * error. A stream fails if the server refuses a new connection, and with `Forgotten` if the server
 * does not know its version. The others then go on over a new connection. An error of the server on an
 * open connection is only its end here, because the same person can sign in again. `SessionNews`
 * tells when the server refused somebody.
 */
export const shareConnections = Effect.fnUntraced(function* <E>(
  connect: (project: {
    readonly parts: Parts;
    readonly projectId: ProjectId;
  }) => Stream.Stream<Forgotten | LiveEvent, E | UiRpc.UiRpcError>
) {
  const visibility = yield* Query.Visibility;
  const followers = yield* Ref.make<Followers<E>>([]);
  const changes = yield* Queue.sliding<undefined>(1);

  yield* Effect.acquireRelease(
    Effect.sync(() =>
      visibility.subscribe(() => {
        Queue.offerUnsafe(changes, undefined);
      })
    ),
    (unsubscribe) => Effect.sync(unsubscribe)
  );

  const open = (group: ProjectFollowers<E>) => {
    const { projectId } = Arr.headNonEmpty(group);

    return keepConnected(
      (parts) => connect({ parts, projectId }),
      Effect.map(
        Ref.get(followers),
        Arr.intersectionWith<Followers<E>[number]>(Equivalence.strictEqual())(
          group
        )
      )
    ).pipe(
      Effect.forkScoped,
      Effect.map((fiber) => ({ fiber, group }))
    );
  };

  yield* Stream.fromQueue(changes).pipe(
    Stream.mapEffect(() =>
      visibility.get() ? Ref.get(followers) : Effect.succeed([])
    ),
    Stream.map(Arr.groupBy(({ projectId }) => projectId)),
    Stream.runFoldEffect(
      () => Record.empty<ProjectId, Effect.Success<ReturnType<typeof open>>>(),
      (connected, current) => {
        const staying = Record.filter(connected, ({ group }, project) =>
          canGoOn(current[project] ?? [], group)
        );

        const fresh = Record.filter(
          current,
          (_, project) => !Record.has(staying, project)
        );

        return Effect.forEach(
          Record.values(Record.difference(connected, staying)),
          ({ fiber }) => Fiber.interrupt(fiber),
          { concurrency: "unbounded", discard: true }
        ).pipe(
          Effect.andThen(
            Effect.all(Record.map(fresh, open), {
              concurrency: "unbounded",
            })
          ),
          Effect.map((opened) => ({ ...staying, ...opened }))
        );
      }
    ),
    Effect.forkScoped
  );

  const setFollowers = (next: (known: Followers<E>) => Followers<E>) =>
    Effect.andThen(
      Ref.update(followers, next),
      Queue.offer(changes, undefined)
    );

  return Effect.fnUntraced(function* ({
    version,
    ...followed
  }: Question & { readonly version?: string | undefined }) {
    const news = yield* Queue.unbounded<
      News,
      E | Forgotten | UiRpc.UiRpcError
    >();

    const follower = { ...followed, news, version: yield* Ref.make(version) };

    yield* Effect.acquireRelease(setFollowers(Arr.append(follower)), () =>
      Effect.andThen(
        setFollowers(Arr.filter((other) => other !== follower)),
        Queue.shutdown(news)
      )
    );

    return Stream.fromQueue(news).pipe(
      Stream.tap((event) => (isLost(event) ? Query.reconnecting : Effect.void)),
      Stream.filter((event) => !isLost(event))
    );
  }, Stream.unwrap);
});
