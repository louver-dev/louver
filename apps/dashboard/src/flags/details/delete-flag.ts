import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ManagementRpcs } from "@louver/rpc/management";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../../api/services/louver-client.ts";
import { Texts } from "../../i18n.ts";
import { rightsIn } from "../../projects/can-edit.ts";
import { ListMembers } from "../../projects/queries/list-members.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";
import { RefusalSchema, refusalOf, refusalText } from "./refusal.ts";

const Events = UiSchema.TaggedEnum({ Closed: {}, Deleted: {} });

class RunDeleteFlag extends UiRpc.CommandService<RunDeleteFlag>()(
  "flags/DeleteFlag",
  { client: LouverClient, group: ManagementRpcs, tag: "flags.delete" }
) {
  static readonly live = changeLayer(this);
}

const Message = UiSchema.TaggedEnum({
  Closed: {},
  Deleted: {},
  Failed: { refusal: RefusalSchema },
  Submitted: {},
  Typed: { text: Schema.String },
});

const start = () => ({ hasTried: false, refusal: Option.none(), typed: "" });

const DeleteFlagNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasTried: Schema.Boolean,
    refusal: Schema.Option(RefusalSchema),
    typed: Schema.String,
  }),
  name: "DeleteFlag",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
    isOpen: Schema.Boolean,
  }),
  queries: {
    members: {
      args: ({ props }) => ({ projectId: props.flag.projectId }),
      query: ListMembers,
    },
    user: { args: () => ({}), query: GetCurrentUser },
  },
  reads: { i18n: Texts },
}).make({
  init: start,
  update: {
    Closed: (state) => state.set(start()).emit(Events.Closed()),
    Deleted: (state) => state.emit(Events.Deleted()),
    Failed: (state, { refusal }) =>
      state.evolve({ refusal: Option.some(refusal) }),
    Submitted: (state) => {
      const { id: flagId, key, projectId } = state.props.flag;
      const next = state.evolve({ hasTried: true, refusal: Option.none() });

      return Str.trim(state.model.typed) === key
        ? next.run(
            RunDeleteFlag.make({ flagId, projectId }).pipe(
              Command.match({
                onFailure: (error) =>
                  Match.value(error).pipe(
                    Match.tag("FlagNotFound", () => Message.Deleted()),
                    Match.orElse((other) =>
                      Message.Failed({
                        refusal: refusalOf(other, "deleteFlag.adminsOnly"),
                      })
                    )
                  ),
                onSuccess: () => Message.Deleted(),
              })
            )
          )
        : next;
    },
    Typed: (state, { text }) => state.evolve({ hasTried: false, typed: text }),
  },
  view: (html, { hasTried, refusal, typed }) => {
    const { environments, flag, isOpen } = html.props;
    const { i18n } = html.reads;
    const { members, user } = html.queries;

    const isForAdmins = user.pipe(
      AsyncResult.value,
      Option.exists((known) =>
        Arr.some(
          environments,
          (environment) =>
            rightsIn(environment, known, members) === "adminsOnly"
        )
      )
    );

    const isWrong = hasTried && Str.trim(typed) !== flag.key;

    const activeIn = Arr.filter(environments, ({ id }) =>
      Arr.some(
        flag.environments,
        ({ environmentId, on }) => on && environmentId === id
      )
    );

    const dialog = {
      isOpen,
      onToggle: () => Message.Closed(),
      title: i18n.text("deleteFlag.title", { name: flag.name }),
    };

    if (isForAdmins) {
      return Dialog(html, {
        ...dialog,
        children: (close) => [
          DialogActions(html).children(
            Button(html, { element: close }).children(
              i18n.text("question.cancel")
            )
          ),
        ],
        description: refusalText(i18n, "deleteFlag.adminsOnly", environments),
      });
    }

    return Dialog(html, {
      ...dialog,
      children: (close) => [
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
        Form(html, {
          children: [
            TextField(html, {
              element: html.input
                .attrs({
                  autocapitalize: "none",
                  autocomplete: "off",
                  autocorrect: "off",
                  spellcheck: "false",
                })
                .class("font-mono"),
              error: isWrong ? i18n.text("deleteFlag.keyWrong") : undefined,
              key: "delete-key",
              label: i18n.text("deleteFlag.key", { key: flag.key }),
              onUpdate: (text) => Message.Typed({ text }),
              value: typed,
            }),
            Option.match(refusal, {
              onNone: () => false,
              onSome: (text) =>
                html.p
                  .attr("role", "alert")
                  .class("mt-3 text-danger")
                  .children(refusalText(i18n, text, environments)),
            }),
            DialogActions(html).children(
              Button(html, { element: close }).children(
                i18n.text("question.cancel")
              ),
              Button(html, {
                busy: html.isRunning(RunDeleteFlag),
                isDanger: true,
                type: "submit",
              }).children(i18n.text("deleteFlag.confirm"))
            ),
          ],
          element: html.form.attr("novalidate", "").class("mt-4"),
          onSubmit: Message.Submitted(),
        }),
      ],
      description: i18n.text("deleteFlag.lead"),
    });
  },
});

/**
 * Asks for the key of a flag and then deletes it everywhere, or says that only an admin can. Keep it on the page after `Deleted`
 * and while the flag goes out of the live list, because a component that goes away cannot tell you
 * how its request ended.
 */
export const DeleteFlag = DeleteFlagNoDeps.pipe(
  Component.provide(RunDeleteFlag.live)
);
