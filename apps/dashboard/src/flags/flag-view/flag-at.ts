import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { allowedList, isRefused } from "../../api/known-items.ts";
import { guardedSection } from "../../components/page-state/guarded-section.ts";
import {
  ProblemSchema,
  loadAgain,
  loadStatus,
} from "../../components/page-state/load.ts";
import type { Flags } from "../../domain/live-flags.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { AppRoute } from "../../routes.ts";
import { DeleteFlag } from "../details/delete-flag.ts";
import { CurrentTime } from "../queries/current-time.ts";
import { listOrOwn, ownFlag } from "../queries/own-flag.ts";
import { WatchFlags } from "../queries/watch-flags.ts";
import { FlagView, FlagViewPropsSchema } from "./flag-view.ts";
import { MissingFlag } from "./missing-flag.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedList: {},
  DeletedFlag: { flagId: FlagIdSchema },
  PassedMinute: {},
  PressedDelete: { flag: FlagOverviewSchema },
  PressedLoad: {},
  PressedRetry: {},
  RequestedCloseQuestion: {},
});

const isProblem = Schema.is(ProblemSchema);

const RetryList = loadAgain("flags/RetryList", WatchFlags);

const flagOfRoute = (
  flags: Flags,
  { params: { flagKey } }: ReturnType<typeof AppRoute.Flag>
) => Arr.findFirst(flags, ({ key }) => key === flagKey);

const tagsOf = (flags: Flags) =>
  Fn.pipe(
    Arr.flatMap(flags, ({ tags }) => tags),
    Arr.dedupe,
    Arr.sortBy(Order.String)
  );

const start = { attempt: 0, isAsking: false, toDelete: Option.none() };

/**
 * The flag that the address names, or a page that says that it does not exist. A person who deletes
 * it gets back to the list. The browser history keeps the flag without the list. So Back shows it at
 * once, with everything that the person typed there, and the list may come later.
 */
export const FlagAt = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    isAsking: Schema.Boolean,
    own: Schema.Option(FlagOverviewSchema),
    toDelete: Schema.Option(FlagOverviewSchema),
  }),
  name: "FlagAt",
  props: Schema.Struct(
    Struct.omit(FlagViewPropsSchema.fields, ["flag", "tags"])
  ),
  queries: {
    flags: {
      args: ({ props }) => ({ projectId: props.environment.projectId }),
      onChange: () => Message.ArrivedList(),
      query: WatchFlags,
      restore: false,
    },
    now: {
      args: () => ({}),
      onChange: () => Message.PassedMinute(),
      query: CurrentTime,
    },
  },
  restore: ({ own }) => ({ ...start, own }),
}).make({
  init: () => ({ ...start, own: Option.none() }),
  update: {
    ArrivedList: (state) => {
      const { flags } = state.queries;

      const next = state.evolve({
        own: (own) => ownFlag(flags, own, state.props.route.params.flagKey),
      });

      return isRefused(flags)
        ? next.evolve({ isAsking: false, toDelete: Option.none() })
        : next;
    },
    DeletedFlag: (state, { flagId }) => {
      const { isAsking, own, toDelete } = state.model;
      const { route } = state.props;
      const flags = listOrOwn(state.queries.flags, own);

      const next = state.send(
        Drafts,
        DraftsMessage.LostSubject({ id: flagId })
      );

      if (Option.exists(flagOfRoute(flags, route), ({ id }) => id !== flagId)) {
        return next.evolve({
          isAsking:
            isAsking && !Option.exists(toDelete, ({ id }) => id === flagId),
        });
      }

      return next.evolve({ own: Option.none() }).run(
        Router.push(
          AppRoute,
          AppRoute.Flags({
            params: Struct.pick(route.params, ["projectKey"]),
            search: Struct.pick(route.search, ["env"]),
          })
        ).pipe(Command.asNoop)
      );
    },
    PassedMinute: (state) =>
      Option.isSome(state.model.own) &&
      state.queries.flags.pipe(loadStatus, isProblem)
        ? state.run(RetryList.make())
        : state,
    PressedDelete: (state, { flag }) =>
      state.evolve({ isAsking: true, toDelete: Option.some(flag) }),
    PressedLoad: (state) => state.run(RetryList.make()),
    PressedRetry: (state) => state.evolve({ attempt: Num.increment }),
    RequestedCloseQuestion: (state) => state.evolve({ isAsking: false }),
  },
  view: (html, { attempt, isAsking, own, toDelete }) => {
    const { props } = html;
    const list = allowedList(html.queries.flags);
    const flags = listOrOwn(list, own);

    return html.div.children(
      Option.match(flagOfRoute(flags, props.route), {
        onNone: () =>
          !isAsking &&
          MissingFlag(html, {
            onEmit: { PressedRetry: () => Message.PressedLoad() },
            props: {
              projectId: props.environment.projectId,
              route: props.route,
              status: list.waiting ? "loading" : loadStatus(list),
            },
          }),
        onSome: (flag) =>
          guardedSection(
            html,
            FlagView(html, {
              onEmit: { PressedDelete: () => Message.PressedDelete({ flag }) },
              props: { ...props, flag, tags: tagsOf(flags) },
            }),
            { attempt, onRetry: Message.PressedRetry() }
          ),
      }),
      Option.match(toDelete, {
        onNone: () => false,
        onSome: (flag) =>
          DeleteFlag(html, {
            onEmit: {
              DeletedFlag: ({ flagId }) => Message.DeletedFlag({ flagId }),
              RequestedClose: () => Message.RequestedCloseQuestion(),
            },
            props: {
              flag,
              environments: props.environments,
              isOpen: isAsking,
            },
          }),
      })
    );
  },
});
