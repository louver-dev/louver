import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { KeyQuestion } from "#dashboard/components/form/key-question.ts";
import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RefusalSchema, refusalOf, refusalText } from "./refusal.ts";

const about = { flagId: FlagIdSchema };

const Events = UiSchema.TaggedEnum({
  DeletedItem: { id: FlagIdSchema },
  RequestedClose: {},
});

class RunDeleteFlag extends UiRpc.CommandService<RunDeleteFlag>()(
  "flags/RunDeleteFlag",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleFlags,
    runGroup: ["flagId"],
    tag: "flags.delete",
  }
) {
  static readonly live = changeLayer(this, {
    asDone: Effect.catchTag("FlagNotFound", () => Effect.void),
  });
}

const Message = UiSchema.TaggedEnum({
  ConfirmedDeletion: {},
  FailedRunDeleteFlag: { ...about, refusal: RefusalSchema },
  RequestedClose: {},
  SucceededRunDeleteFlag: about,
});

const DeleteFlagNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ refusal: Schema.Option(RefusalSchema) }),
  name: "DeleteFlag",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
    isOpen: Schema.Boolean,
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({ refusal: Option.none() }),
  update: {
    ConfirmedDeletion: (state) => {
      const { id: flagId, projectId } = state.props.flag;

      return state.evolve({ refusal: Option.none() }).run(
        RunDeleteFlag.make({ flagId, projectId }).pipe(
          Command.match({
            onFailure: (error) =>
              Message.FailedRunDeleteFlag({
                flagId,
                refusal: refusalOf(error, "deleteFlag.adminsOnly"),
              }),
            onSuccess: () => Message.SucceededRunDeleteFlag({ flagId }),
          })
        )
      );
    },
    FailedRunDeleteFlag: (state, { flagId, refusal }) =>
      state.props.isOpen && state.props.flag.id === flagId
        ? state.evolve({ refusal: Option.some(refusal) })
        : state.run(SayUnsaved.make()),
    RequestedClose: (state) =>
      state.evolve({ refusal: Option.none() }).emit(Events.RequestedClose()),
    SucceededRunDeleteFlag: (state, { flagId }) =>
      state.emit(Events.DeletedItem({ id: flagId })),
  },
  view: (html, { refusal }) => {
    const { environments, flag, isOpen } = html.props;
    const { i18n } = html.reads;

    const activeIn = Arr.filter(environments, ({ id }) =>
      Arr.some(
        flag.environments,
        ({ environmentId, on }) => on && environmentId === id
      )
    );

    return KeyQuestion(html, {
      onEmit: {
        Confirmed: () => Message.ConfirmedDeletion(),
        RequestedClose: () => Message.RequestedClose(),
      },
      props: {
        isOpen,
        confirm: i18n.text("deleteFlag.confirm"),
        isBusy: html.isRunning(RunDeleteFlag, { flagId: flag.id }),
        label: i18n.text("deleteFlag.key", { key: flag.key }),
        lead: i18n.text("deleteFlag.lead"),
        problem: refusal.pipe(
          Option.map((text) => refusalText(i18n, text, environments)),
          Option.getOrUndefined
        ),
        title: i18n.text("deleteFlag.title", { name: flag.name }),
        wanted: flag.key,
        wrong: i18n.text("deleteFlag.keyWrong"),
      },
      slots: {
        note:
          Arr.isReadonlyArrayNonEmpty(activeIn) &&
          html.p.class("mt-3 text-pretty").children(
            i18n.rich(
              "deleteFlag.isOn",
              {
                environments: (names) =>
                  html.bdi.class("font-semibold").children(names),
              },
              {
                environments: i18n.list(Arr.map(activeIn, ({ name }) => name)),
              }
            )
          ),
      },
    });
  },
});

/**
 * Asks for the key of a flag and then deletes it everywhere. Keep it on the page after `DeletedItem`
 * and while the flag goes off the page, because a component that goes away cannot tell you
 * how its request ended. The person can close it before the answer and open it for another flag, so
 * `DeletedItem` says which one is gone.
 */
export const DeleteFlag = DeleteFlagNoDeps.pipe(
  Component.provide(RunDeleteFlag.live)
);
