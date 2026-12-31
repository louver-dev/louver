import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { Button } from "@louver/ui/button";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { OneThing } from "#dashboard/components/page-state/guarded-section.ts";
import { LoadStatusSchema } from "#dashboard/components/page-state/load.ts";
import { Drafts, DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";
import { DeleteFlag } from "#dashboard/flags/details/delete-flag.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { FlagView, FlagViewPropsSchema } from "./flag-view.ts";
import { MissingFlag } from "./missing-flag.ts";

const Events = UiSchema.TaggedEnum({ DeletedFlag: {}, PressedLoad: {} });

const Message = UiSchema.TaggedEnum({
  DeletedFlag: { flagId: FlagIdSchema },
  PressedDelete: { flag: FlagOverviewSchema },
  PressedLoad: {},
  PressedRetry: {},
  RequestedCloseQuestion: {},
});

const start = { attempt: 0, isAsking: false, toDelete: Option.none() };

/**
 * The flag that the address names, or a page that says that it does not exist. A person who deletes
 * it gets back to the list. `PressedLoad` asks for the flag again. `DeletedFlag` says that the person
 * deleted the flag, and that no other one has its key.
 */
export const FlagAt = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    isAsking: Schema.Boolean,
    toDelete: Schema.Option(FlagOverviewSchema),
  }),
  name: "FlagAt",
  props: Schema.Struct({
    ...FlagViewPropsSchema.fields,
    /** It is missing if no flag has the key. */
    flag: Schema.optional(FlagOverviewSchema),
    /** Whether the page has asked the server for the flag just now. */
    status: LoadStatusSchema,
  }),
  reads: { i18n: Texts },
  restore: () => start,
}).make({
  init: () => start,
  update: {
    DeletedFlag: (state, { flagId }) => {
      const { isAsking, toDelete } = state.model;
      const { flag, route } = state.props;

      const next = state.send(
        Drafts,
        DraftsMessage.LostSubject({ id: flagId })
      );

      if (flag !== undefined && flag.id !== flagId) {
        return next.evolve({
          isAsking:
            isAsking && !Option.exists(toDelete, ({ id }) => id === flagId),
        });
      }

      return next.emit(Events.DeletedFlag()).run(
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
    PressedLoad: (state) => state.emit(Events.PressedLoad()),
    PressedRetry: (state) => state.evolve({ attempt: Num.increment }),
    RequestedCloseQuestion: (state) => state.evolve({ isAsking: false }),
  },
  view: (html, { attempt, isAsking, toDelete }) => {
    const { flag, status, ...props } = html.props;
    const { environment, environments, route } = props;

    return OneThing(html, {
      missing: () =>
        MissingFlag(html, {
          onEmit: { PressedRetry: () => Message.PressedLoad() },
          props: { projectId: environment.projectId, route, status },
        }),
      onRetry: Message.PressedRetry(),
      question: (asked) =>
        DeleteFlag(html, {
          onEmit: {
            DeletedFlag: ({ flagId }) => Message.DeletedFlag({ flagId }),
            RequestedClose: () => Message.RequestedCloseQuestion(),
          },
          props: { environments, flag: asked, isOpen: isAsking },
        }),
      section: (known) =>
        FlagView(html, {
          props: { ...props, flag: known },
          slots: {
            deletion: Button(html, {
              isDanger: true,
              onPress: Message.PressedDelete({ flag: known }),
              variant: "quiet",
            }).children(html.reads.i18n.text("deleteFlag.open")),
          },
        }),
      thing: Option.fromUndefinedOr(flag),
      attempt,
      isAsking,
      toDelete,
    });
  },
});
