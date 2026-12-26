import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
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
  Closed: {},
  Deleted: {},
  PressedDelete: { flag: FlagOverviewSchema },
  Retried: {},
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
    Closed: (state) => state.evolve({ isAsking: false }),
    Deleted: (state) => {
      const { params, search } = state.props.route;

      return Option.match(state.model.toDelete, {
        onNone: () => state.model,
        onSome: ({ id }) =>
          state.send(Drafts, DraftsMessage.Lost({ id })).run(
            Router.push(
              AppRoute,
              AppRoute.Flags({
                params: Struct.pick(params, ["projectKey"]),
                search: Struct.pick(search, ["env"]),
              })
            ).pipe(Command.asNoop)
          ),
      });
    },
    PressedDelete: (state, { flag }) =>
      state.evolve({ isAsking: true, toDelete: Option.some(flag) }),
    Retried: (state) => state.evolve({ attempt: Num.increment }),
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
            { attempt, onRetry: Message.Retried() }
          ),
      }),
      Option.match(toDelete, {
        onNone: () => false,
        onSome: (flag) =>
          DeleteFlag(html, {
            onEmit: {
              Closed: () => Message.Closed(),
              Deleted: () => Message.Deleted(),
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
