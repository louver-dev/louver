import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { CurrentTime } from "#dashboard/api/current-time.ts";
import { hasArrived, unasked } from "#dashboard/api/known-items.ts";
import {
  loadAgain,
  loadStatus,
  withoutValue,
} from "#dashboard/components/page-state/load.ts";
import {
  ListEnvironments,
  ofProject,
} from "#dashboard/projects/queries/project/list-environments.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";

/** Something of a project that has a place in each environment, such as a flag. */
export interface Placed {
  readonly environments: readonly { readonly environmentId: EnvironmentId }[];
}

/** What the page of one thing asks for. */
export type ItemArgs = Schema.Codec<
  { readonly key: EntityKey; readonly projectId: ProjectId },
  unknown
>;

/** What the server answers then. The `version` is the one of the project, and `people` has the names in the thing, if there is one. */
export type ItemAnswer = Schema.Codec<
  {
    readonly people?: typeof MentionedPeopleSchema.Type;
    readonly version: string;
  },
  unknown
>;

/** Why it did not answer. */
export type ItemFailure = Schema.Codec<{ readonly _tag: string }, unknown>;

/** Where the page of one thing gets it from. */
export interface ItemSource<
  Self,
  Name extends string,
  Args extends ItemArgs,
  Answer extends ItemAnswer,
  Failure extends ItemFailure,
  Item extends Placed,
  Route,
> {
  /** What else a new version of the project can change on the page. */
  readonly alsoStale: readonly Query.Target[];
  /** The thing in an answer, unless the project has none with the key. */
  readonly itemOf: (answer: Answer["Type"]) => Option.Option<Item>;
  readonly keyOf: (route: Route) => EntityKey;
  readonly query: Query.Service<Self, Name, Args, Answer, Failure>;
}

/**
 * What the page of one thing needs to load it and to keep it.
 *
 * Put `model`, `init` and `queries` into the component of the page, and call `heard` after every
 * answer. The browser history then keeps the thing: Back shows it at once, with everything that the
 * person typed there, and the answer of the server may come later.
 *
 * `read` says what to draw. `status` is the one of the page, and `itemStatus` is only
 * `ready` when the server has said whether the thing exists.
 */
export const loadedItem = <
  Self,
  Name extends string,
  Args extends ItemArgs,
  Answer extends ItemAnswer,
  Failure extends ItemFailure,
  Item extends Placed,
  Route,
>({
  alsoStale,
  itemOf,
  keyOf,
  query,
}: ItemSource<Self, Name, Args, Answer, Failure, Item, Route>) => {
  const { key } = query;

  interface Loaded {
    readonly environments: Query.Result<typeof ListEnvironments>;
    readonly item: AsyncResult.AsyncResult<Answer["Type"], Failure["Type"]>;
    readonly now: Query.Result<typeof CurrentTime>;
    readonly version: Query.Result<typeof WatchVersion>;
  }

  interface Page {
    readonly model: { readonly own: Option.Option<Answer["Type"]> };
    readonly queries: Loaded;
  }

  return {
    heard: ({ model: { own }, queries: { item } }: Page) => ({
      own: hasArrived(item)
        ? AsyncResult.value(item).pipe(
            Option.filter((answer) => Option.isSome(itemOf(answer)))
          )
        : own,
    }),
    init: { own: Option.none<Answer["Type"]>() },
    model: { own: Schema.Option(query.success) },
    queries: <M>(onChange: () => M) => ({
      environments: { onChange, args: ofProject, query: ListEnvironments },
      item: {
        onChange,
        query,
        args: ({
          props: { project, route },
        }: {
          readonly props: {
            readonly project: { readonly id: ProjectId };
            readonly route: Route;
          };
        }) => ({ key: keyOf(route), projectId: project.id }),
        restore: false as const,
      },
      now: { onChange, args: () => ({}), query: CurrentTime },
      version: {
        args: ofProject,
        query: WatchVersion,
        restore: false as const,
      },
    }),
    read: ({ model: { own }, queries }: Page) => {
      const { environments, item, now, version } = queries;

      const answer = AsyncResult.value(item).pipe(Option.orElse(() => own));
      const isKnown = Option.isSome(answer);
      const isUnasked = Option.exists(answer, (it) => it.version === unasked);
      const asked = isUnasked ? withoutValue(item) : item;
      const isLost = !AsyncResult.isInitial(version) && version.waiting;
      const around = loadStatus(environments, now);

      return {
        isKnown,
        isOld: isKnown && !isUnasked && (AsyncResult.isFailure(item) || isLost),
        item: Option.flatMap(answer, itemOf),
        itemStatus: item.waiting ? "loading" : loadStatus(asked),
        people: answer.pipe(
          Option.flatMapNullishOr(({ people }) => people),
          Option.getOrElse(() => [])
        ),
        status: around === "ready" && !isKnown ? loadStatus(item) : around,
      } as const;
    },
    refresh: () => loadAgain(`${key}/Refresh`, query, ...alsoStale).make(),
    retry: () =>
      loadAgain(`${key}/Retry`, query, ListEnvironments, WatchVersion).make(),
  };
};
