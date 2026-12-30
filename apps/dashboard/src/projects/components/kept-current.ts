import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import * as Query from "effect/ui/Query";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { growingWaits } from "#dashboard/api/share-connections.ts";
import { untilVisible } from "#dashboard/api/while-visible.ts";
import type { WatchVersion } from "#dashboard/projects/queries/watch-version.ts";

const Events = UiSchema.TaggedEnum({ Outdated: {} });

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
      state.props.isWaiting ? state.model : state.emit(Events.Outdated()),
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
 * again from time to time, and soon after the connection is back.
 */
export const KeptCurrent = <M, A extends { readonly version: string }>(
  html: Html.H<M>,
  options: {
    readonly newest: Query.Result<typeof WatchVersion>;
    readonly onOutdated: M;
    readonly shown: AsyncResult.AsyncResult<A, { readonly _tag: string }>;
  }
) => {
  const { newest, onOutdated, shown } = options;

  return Watcher(html, {
    onEmit: { Outdated: () => onOutdated },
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
    onEmit: { Outdated: () => options.onRetry },
    props: {
      isFailed: Arr.isReadonlyArrayNonEmpty(failed),
      isLost: false,
      isWaiting: Arr.some(failed, ({ waiting }) => waiting),
    },
  });
};
