import type {
  LiveFlagsSchema,
  LivePartsSchema,
} from "@louver/contracts/flag/live";
import type { ProjectId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HashMap from "effect/HashMap";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

export type LiveEvent = typeof LiveFlagsSchema.Type;

export type Parts = typeof LivePartsSchema.Type;

type Part = Parts[number]["part"];

type News = LiveEvent | UiRpc.UiRpcError;

interface Follower<E> {
  readonly news: Queue.Queue<News, E>;
  readonly part: Part;
  readonly version: Ref.Ref<string | undefined>;
}

type Followers<E> = readonly Follower<E | UiRpc.UiRpcError>[];

const followedParts = <E>(followers: Followers<E>) =>
  Effect.forEach(
    followers,
    ({ part, version }) =>
      version.pipe(
        Ref.get,
        Effect.map((known) =>
          known === undefined ? { part } : { part, version: known }
        )
      ),
    { concurrency: 1 }
  );

const partOf = (event: LiveEvent) =>
  "segments" in event ? "segments" : "flags";

const deliver = <E>(followers: Followers<E>, event: LiveEvent) =>
  Effect.forEach(
    Arr.filter(followers, ({ part }) => part === partOf(event)),
    ({ news, version }) =>
      Queue.offer(news, event).pipe(
        Effect.andThen(Ref.update(version, (known) => event.version ?? known)),
        Effect.uninterruptible
      ),
    { concurrency: 1, discard: true }
  );

const tellLost = <E>(followers: Followers<E>, reason: UiRpc.UiRpcError) =>
  Effect.forEach(
    followers,
    Effect.fnUntraced(function* ({ news, version }) {
      const known = yield* Ref.get(version);

      return yield* known === undefined
        ? Queue.fail(news, reason)
        : Queue.offer(news, reason);
    }),
    { concurrency: 1, discard: true }
  );

const isLost = Schema.is(UiRpc.UiRpcError);

const backoff = Schedule.min([
  Schedule.exponential("1 second"),
  Schedule.spaced("30 seconds"),
]);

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
  connect: (parts: Parts) => Stream.Stream<LiveEvent, E | UiRpc.UiRpcError>,
  followers: Followers<E>,
  hasStarted: Ref.Ref<boolean>
) => {
  const canRetry = Schedule.while(
    backoff,
    ({ input }: { readonly input: unknown }) =>
      isLost(input) ? Ref.get(hasStarted) : Effect.succeed(false)
  );

  return followedParts(followers).pipe(
    Effect.map(connect),
    Stream.unwrap,
    Stream.timeoutOrElse({
      duration: "35 seconds",
      orElse: () =>
        Stream.fail(new UiRpc.UiRpcError({ kind: "TransportError" })),
    }),
    Stream.onFirst(() => Ref.set(hasStarted, true)),
    Stream.tap((event) => deliver(followers, event)),
    endAfterFirst,
    Stream.repeat(Schedule.spaced("1 second")),
    Stream.tapError((reason) =>
      isLost(reason) ? tellLost(followers, reason) : Effect.void
    ),
    Stream.retry(canRetry)
  );
};

const makeConnection = Effect.fnUntraced(function* <E>(
  connect: (parts: Parts) => Stream.Stream<LiveEvent, E | UiRpc.UiRpcError>,
  onFailure: Effect.Effect<void>
) {
  const visibility = yield* Query.Visibility;
  const followers = yield* Ref.make<Followers<E>>([]);
  const hasStarted = yield* Ref.make(false);
  const changes = yield* Queue.sliding<undefined>(1);

  yield* Effect.acquireRelease(
    Effect.sync(() =>
      visibility.subscribe(() => {
        Queue.offerUnsafe(changes, undefined);
      })
    ),
    (unsubscribe) => Effect.sync(unsubscribe)
  );

  yield* Stream.fromQueue(changes).pipe(
    Stream.mapEffect(() => Ref.get(followers)),
    Stream.map((current) => (visibility.get() ? current : [])),
    Stream.changesWith((before, current) => before === current),
    Stream.switchMap((current) =>
      Arr.isReadonlyArrayNonEmpty(current)
        ? keepConnected(connect, current, hasStarted)
        : Stream.never
    ),
    Stream.runDrain,
    Effect.tapCause((cause) =>
      onFailure.pipe(
        Effect.andThen(Ref.get(followers)),
        Effect.flatMap(
          Effect.forEach(({ news }) => Queue.failCause(news, cause), {
            concurrency: 1,
            discard: true,
          })
        )
      )
    ),
    Effect.forkScoped
  );

  return {
    setFollowers: (next: (known: Followers<E>) => Followers<E>) =>
      Effect.andThen(
        Ref.update(followers, next),
        Queue.offer(changes, undefined)
      ),
  };
});

/**
 * Follows parts of a project, for a `Query.StreamService`. All parts of a project that somebody
 * follows at the same time come over one connection. `version` is what the page already has of the
 * part, so that the server sends only the rest.
 *
 * It is connected while the page is visible, and connects again after a normal end, after an error,
 * and after 35 seconds without a sign of life. A stream fails if the server refuses a new connection,
 * or if the connection is lost while the page has nothing to show. An error of the server on an open
 * connection is only its end, because the same person can sign in again.
 */
export const shareConnections = Effect.fnUntraced(function* <E>(
  connect: (project: {
    readonly parts: Parts;
    readonly projectId: ProjectId;
  }) => Stream.Stream<LiveEvent, E | UiRpc.UiRpcError>
) {
  const scope = yield* Effect.scope;
  const lock = yield* Semaphore.make(1);

  const connections = yield* Ref.make(
    HashMap.empty<
      ProjectId,
      Effect.Success<ReturnType<typeof makeConnection<E>>>
    >()
  );

  const connectionOf = Effect.fnUntraced(
    function* (projectId: ProjectId) {
      const known = yield* connections.pipe(
        Ref.get,
        Effect.map((all) => HashMap.get(all, projectId))
      );

      if (Option.isSome(known)) {
        return known.value;
      }

      const made = yield* makeConnection(
        (parts) => connect({ parts, projectId }),
        Ref.update(connections, HashMap.remove(projectId))
      ).pipe(Scope.provide(scope));

      yield* Ref.update(connections, HashMap.set(projectId, made));

      return made;
    },
    (connection) => lock.withPermit(connection)
  );

  return Effect.fnUntraced(function* ({
    part,
    projectId,
    version,
  }: Pick<Parts[number], "part"> & {
    readonly projectId: ProjectId;
    readonly version: string | undefined;
  }) {
    const { setFollowers } = yield* connectionOf(projectId);

    const news = yield* Queue.unbounded<News, E | UiRpc.UiRpcError>();
    const follower = { news, part, version: yield* Ref.make(version) };

    yield* Effect.acquireRelease(setFollowers(Arr.append(follower)), () =>
      setFollowers(Arr.filter((other) => other !== follower))
    );

    return Stream.fromQueue(news).pipe(
      Stream.tap((event) => (isLost(event) ? Query.reconnecting : Effect.void)),
      Stream.filter((event) => !isLost(event))
    );
  }, Stream.unwrap);
});
