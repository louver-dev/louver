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

import { guardedSection } from "../../components/page-state/guarded-section.ts";
import type { Flags } from "../../domain/live-flags.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { AppRoute } from "../../routes.ts";
import { DeleteFlag } from "../details/delete-flag.ts";
import { FlagView, FlagViewPropsSchema } from "./flag-view.ts";
import { MissingFlag } from "./missing-flag.ts";

const Message = UiSchema.TaggedEnum({
  DeletedFlag: { flagId: FlagIdSchema },
  PressedDelete: { flag: FlagOverviewSchema },
  PressedRetry: {},
  RequestedCloseQuestion: {},
});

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

/** The flag that the address names, or a page that says that it does not exist. A person who deletes it gets back to the list. */
export const FlagAt = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    isAsking: Schema.Boolean,
    toDelete: Schema.Option(FlagOverviewSchema),
  }),
  name: "FlagAt",
  props: Schema.Struct({
    ...Struct.omit(FlagViewPropsSchema.fields, ["flag", "tags"]),
    flags: Schema.Array(FlagOverviewSchema),
  }),
  restore: false,
}).make({
  init: () => ({ attempt: 0, isAsking: false, toDelete: Option.none() }),
  update: {
    DeletedFlag: (state, { flagId }) => {
      const { isAsking, toDelete } = state.model;
      const { flags, route } = state.props;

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

      return next.run(
        Router.push(
          AppRoute,
          AppRoute.Flags({
            params: Struct.pick(route.params, ["projectKey"]),
            search: Struct.pick(route.search, ["env"]),
          })
        ).pipe(Command.asNoop)
      );
    },
    PressedDelete: (state, { flag }) =>
      state.evolve({ isAsking: true, toDelete: Option.some(flag) }),
    PressedRetry: (state) => state.evolve({ attempt: Num.increment }),
    RequestedCloseQuestion: (state) => state.evolve({ isAsking: false }),
  },
  view: (html, { attempt, isAsking, toDelete }) => {
    const { flags, ...props } = html.props;

    return html.div.children(
      Option.match(flagOfRoute(flags, props.route), {
        onNone: () =>
          !isAsking &&
          MissingFlag(html, {
            props: {
              projectId: props.environment.projectId,
              route: props.route,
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
