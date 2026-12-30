import type { ProjectId } from "@louver/contracts/id";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as Query from "effect/ui/Query";
import type * as UiRpc from "effect/ui/UiRpc";

import type { ListQuestion, LiveEvent, LiveServer } from "./live-server.ts";
import {
  isForgotten,
  shareConnections,
  whileLost,
} from "./share-connections.ts";

type Events<E> = Stream.Stream<LiveEvent, E | UiRpc.UiRpcError>;

const until = ({ get, subscribe }: Query.Signal, isVisible: boolean) =>
  Effect.suspend(() =>
    get() === isVisible
      ? Effect.undefined
      : Effect.callback<undefined>((resume) => {
          const unsubscribe = subscribe(() => {
            unsubscribe();

            resume(Effect.undefined);
          });

          return Effect.sync(unsubscribe);
        })
  );

const whileVisible: <A, E>(
  visibility: Query.Signal,
  effect: Effect.Effect<A, E>
) => Effect.Effect<A, E> = (visibility, effect) =>
  until(visibility, true).pipe(
    Effect.andThen(
      Effect.raceFirst(
        Effect.asSome(effect),
        Effect.as(until(visibility, false), Option.none())
      )
    ),
    Effect.flatMap((result) =>
      Option.isSome(result)
        ? Effect.succeed(result.value)
        : whileVisible(visibility, effect)
    )
  );

/**
 * Follows projects like `shareConnections`. `followVersion` gives the version of a project, at the
 * start and after each change, and needs only the connection.
 *
 * `followList` loads a list without a `version` first. The connection opens when somebody pulls more
 * than this first element, so a server render only loads.
 *
 * A list also loads again if the server has forgotten its version, while the page is visible. The page
 * says that it may be out of date until the list is there. If the server does not know the new version
 * either, for example because another server answered, the connection sends all items.
 */
export const loadAndFollow = Effect.fnUntraced(function* <E>({
  load,
  watch,
}: LiveServer<E>) {
  const visibility = yield* Query.Visibility;

  const follow = yield* shareConnections(watch);

  const followList = Effect.fnUntraced(function* ({
    version: known,
    ...question
  }: ListQuestion & { readonly version?: string | undefined }) {
    const next = yield* Ref.make<Events<E>>(Stream.empty);

    const goOnFrom = (version: string | undefined, whenForgotten: Events<E>) =>
      Ref.set(next, whenForgotten).pipe(
        Effect.as(follow({ ...question, version })),
        Stream.unwrap,
        Stream.onFirst(() => Ref.set(next, loadAgain)),
        Stream.catchIf(isForgotten, () =>
          Query.reconnecting.pipe(Effect.as(Stream.empty), Stream.unwrap)
        )
      );

    const goOnAfter = (loading: ReturnType<typeof load>) =>
      loading.pipe(
        Effect.tap(({ version }) =>
          Ref.set(next, goOnFrom(version, goOnFrom(undefined, loadAgain)))
        ),
        Stream.fromEffect
      );

    const loadAgain: Events<E> = goOnAfter(
      whileVisible(visibility, Effect.retry(load(question), whileLost))
    );

    yield* Ref.set(
      next,
      known === undefined
        ? goOnAfter(load(question))
        : goOnFrom(known, loadAgain)
    );

    return next.pipe(Ref.get, Stream.unwrap, Stream.forever);
  }, Stream.unwrap);

  const followVersion = (projectId: ProjectId) =>
    follow({ projectId, part: "project" }).pipe(
      Stream.catchIf(isForgotten, Stream.die),
      Stream.map(({ version }) => version),
      Stream.filter(Predicate.isNotUndefined)
    );

  return { followList, followVersion };
});
