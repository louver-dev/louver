import type { EnvironmentId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import * as Query from "effect/ui/Query";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { growingWaits } from "#dashboard/api/share-connections.ts";
import { untilVisible } from "#dashboard/api/while-visible.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import type { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";

const Events = UiSchema.TaggedEnum({ Failed: {}, Outdated: {} });

const Message = UiSchema.TaggedEnum({ ComparedVersions: {}, WaitedLong: {} });

const PropsSchema = Schema.Struct({
  isFailed: Schema.Boolean,
  isLost: Schema.Boolean,
  isWaiting: Schema.Boolean,
  newest: Schema.optional(Schema.String),
  shown: Schema.optional(Schema.String),
});

const isOutdated = (
  { isWaiting, newest, shown }: typeof PropsSchema.Type,
  asked: string | undefined
) =>
  !isWaiting &&
  shown !== undefined &&
  newest !== undefined &&
  !Arr.contains([shown, asked], newest);

const retries = Query.Visibility.pipe(
  Effect.map((visibility) =>
    Stream.fromSchedule(growingWaits).pipe(
      Stream.mapEffect(() => untilVisible(visibility)),
      Stream.as(Message.WaitedLong())
    )
  ),
  Stream.unwrap
);

const Watcher = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ asked: Schema.optional(Schema.String) }),
  name: "KeptCurrent",
  props: PropsSchema,
  restore: false,
}).make({
  init: () => ({}),
  subscriptions: ({ model: { asked }, props }) => [
    isOutdated(props, asked) &&
      Subscription.make("Outdated", `${props.newest}`, () =>
        Stream.succeed(Message.ComparedVersions())
      ),
    props.isFailed &&
      Subscription.make("Retry", `${props.isLost}`, () => retries),
  ],
  update: {
    ComparedVersions: (state) =>
      isOutdated(state.props, state.model.asked)
        ? state.evolve({ asked: state.props.newest }).emit(Events.Outdated())
        : state.model,
    WaitedLong: (state) =>
      state.props.isWaiting ? state.model : state.emit(Events.Failed()),
  },
  view: (html) => html.span.class("hidden"),
});

/**
 * Keeps what a page shows of a project current, and draws nothing. `shown` is the result of the
 * query, whose value has the `version` of the project that it is from. `newest` is the result of
 * `WatchVersion`. Load `shown` again on every `onOutdated`, with `Query.invalidate`.
 *
 * It compares the two versions again whenever one of them is different. So the page also gets there
 * after a request that failed, a lost connection or an answer that came late. After a failure it asks
 * again from time to time, and soon after the connection is back. That is `onFailed`, if the page can
 * then ask for less than after a change of the project.
 */
export const KeptCurrent = <M, A extends { readonly version: string }>(
  html: Html.H<M>,
  options: {
    readonly newest: Query.Result<typeof WatchVersion>;
    readonly onFailed?: M;
    readonly onOutdated: M;
    readonly shown: AsyncResult.AsyncResult<A, { readonly _tag: string }>;
  }
) => {
  const { newest, onOutdated, onFailed = onOutdated, shown } = options;

  return Watcher(html, {
    onEmit: { Failed: () => onFailed, Outdated: () => onOutdated },
    props: {
      isFailed: AsyncResult.isFailure(shown),
      isLost: newest.waiting,
      isWaiting: shown.waiting,
      newest: AsyncResult.value(newest).pipe(Option.getOrUndefined)?.version,
      shown: AsyncResult.value(shown).pipe(
        Option.map(({ version }) => version),
        Option.getOrUndefined
      ),
    },
  });
};

/** The `version` of an answer that no change of the project makes old, such as the one about a segment that is gone. */
export const everyVersion = "";

/**
 * How far an answer about a project can be trusted. `newest` and `shown` are the ones of `KeptCurrent`.
 *
 * - `current`: it is the newest one that the page can get. While the live connection is lost, that is the last one that arrived.
 * - `old`: another one is on its way, or the project has changed since. It can stay in sight, but nobody should decide by it without another sign that it is still right.
 * - `loading`: there is none yet.
 * - `failed`: it did not load, and `KeptCurrent` tries again.
 * - `retrying`: it loads again after that.
 */
export const answerState = ({
  newest,
  shown,
}: {
  readonly newest: Query.Result<typeof WatchVersion>;
  readonly shown: AsyncResult.AsyncResult<
    { readonly version: string },
    unknown
  >;
}) => {
  if (AsyncResult.isFailure(shown)) {
    return shown.waiting ? "retrying" : "failed";
  }

  if (AsyncResult.isInitial(shown)) {
    return "loading";
  }

  const { version = shown.value.version } =
    AsyncResult.isSuccess(newest) && !newest.waiting ? newest.value : {};

  const isNewest = Arr.contains([everyVersion, version], shown.value.version);

  return isNewest && !shown.waiting ? "current" : "old";
};

const joinedIds = (ids: readonly EnvironmentId[]) =>
  Arr.join(Arr.sort(ids, Order.String), " ");

/**
 * Keeps the environments of a page current, and draws nothing. `places` come from something else in
 * the project that has a place for each environment, such as a segment. If the page has nothing like
 * that, give it the `version` of the project instead. Leave both out while an answer with places is on
 * its way. Load the environments again on every `onOutdated`, with `Query.invalidate`.
 *
 * It asks once for every change of the environments in `places`, or else for every `version`, and
 * again from time to time after a failure.
 */
export const KeptEnvironments = <M>(
  html: Html.H<M>,
  options: {
    readonly environments: Query.Result<typeof ListEnvironments>;
    readonly onOutdated: M;
    readonly places:
      | readonly { readonly environmentId: EnvironmentId }[]
      | undefined;
    readonly version?: string | undefined;
  }
) => {
  const { environments, onOutdated, places, version } = options;

  const newest =
    places === undefined
      ? version
      : joinedIds(Arr.map(places, ({ environmentId }) => environmentId));

  return Watcher(html, {
    key: `environments ${newest}`,
    onEmit: () => onOutdated,
    props: {
      newest,
      isFailed: AsyncResult.isFailure(environments),
      isLost: false,
      isWaiting: environments.waiting,
      shown: AsyncResult.value(environments).pipe(
        Option.map((known) => joinedIds(Arr.map(known, ({ id }) => id))),
        Option.getOrUndefined
      ),
    },
  });
};

/**
 * Asks again from time to time after one of these searches failed, and draws nothing. Load them again
 * on `onRetry`, with `Query.invalidate`.
 */
export const RetriedSearch = <M>(
  html: Html.H<M>,
  options: {
    readonly onRetry: M;
    readonly results: readonly AsyncResult.AsyncResult<
      unknown,
      { readonly _tag: string }
    >[];
  }
) => {
  const failed = Arr.filter(options.results, (result) =>
    AsyncResult.isFailure(result)
  );

  return Watcher(html, {
    onEmit: () => options.onRetry,
    props: {
      isFailed: Arr.isReadonlyArrayNonEmpty(failed),
      isLost: false,
      isWaiting: Arr.some(failed, ({ waiting }) => waiting),
    },
  });
};
