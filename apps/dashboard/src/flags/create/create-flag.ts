import { ProjectIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EntityKeySchema } from "@louver/contracts/key";
import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { Form, focusInvalid } from "@louver/ui/form";
import { Icon } from "@louver/ui/icon";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Texts } from "../../i18n.ts";
import { canEdit } from "../../projects/can-edit.ts";
import { ListMembers } from "../../projects/queries/list-members.ts";
import { AppRoute } from "../../routes.ts";
import { NewFlag } from "../new-flag.ts";
import { NewFlagFields } from "./new-flag-fields.ts";
import { OpenWhenListed } from "./open-when-listed.ts";
import { RunCreateFlag } from "./run-create-flag.ts";
import { focusAfter } from "./variant-fields.ts";

const RefusalSchema = Schema.Literals([
  "createFlag.forbidden",
  "createFlag.invalid",
  "form.unavailable",
]);

const Message = UiSchema.TaggedEnum({
  Created: { key: EntityKeySchema },
  Edited: { edit: NewFlag.Edit },
  Failed: { refusal: RefusalSchema },
  FoundInvalid: { issues: InvalidFlag.fields.issues },
  FoundKeyTaken: {},
  Submitted: {},
  Toggled: { isOpen: Schema.Boolean },
});

const FormElement = Html.ref("CreateFlagForm", "form");

const start = () => ({
  created: Option.none(),
  flag: NewFlag.empty(),
  isOpen: false,
  refusal: Option.none(),
});

const CreateFlagNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    created: Schema.Option(EntityKeySchema),
    flag: NewFlag.Schema,
    isOpen: Schema.Boolean,
    refusal: Schema.Option(RefusalSchema),
  }),
  name: "CreateFlag",
  props: Schema.Struct({
    projectId: ProjectIdSchema,
    route: AppRoute.subset(["Flags"]),
    user: UserSchema,
  }),
  queries: {
    members: {
      args: ({ props }) =>
        props.user.owner ? undefined : { projectId: props.projectId },
      query: ListMembers,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: start,
  update: {
    Created: (state, { key }) => state.evolve({ created: Option.some(key) }),
    Edited: (state, { edit }) => {
      const flag = NewFlag.edit(state.model.flag, edit);
      const next = state.evolve({ flag });

      return Option.match(focusAfter(flag, edit), {
        onNone: () => next,
        onSome: (focus) => next.run(focus),
      });
    },
    Failed: (state, { refusal }) =>
      state.evolve({ refusal: Option.some(refusal) }),
    FoundInvalid: (state, { issues }) =>
      state
        .evolve({
          flag: (flag) => NewFlag.refuse(flag, issues),
          refusal: Option.some("createFlag.invalid"),
        })
        .run(focusInvalid(FormElement)),
    FoundKeyTaken: (state) =>
      state.evolve({ flag: NewFlag.refuseKey }).run(focusInvalid(FormElement)),
    Submitted: (state) => {
      const { projectId, user } = state.props;
      const flag = NewFlag.submit(state.model.flag);
      const next = state.evolve({ flag, refusal: Option.none() });

      return NewFlag.details(flag).pipe(
        Option.match({
          onNone: () => next,
          onSome: (details) =>
            next.run(
              RunCreateFlag.make({
                ...details,
                maintainerId: user.id,
                projectId,
              }).pipe(
                Command.match({
                  onFailure: (error) =>
                    Match.value(error).pipe(
                      Match.tag("KeyTaken", () => Message.FoundKeyTaken()),
                      Match.tag("InvalidFlag", ({ issues }) =>
                        Message.FoundInvalid({ issues })
                      ),
                      Match.tag("Forbidden", () =>
                        Message.Failed({ refusal: "createFlag.forbidden" })
                      ),
                      Match.orElse(() =>
                        Message.Failed({ refusal: "form.unavailable" })
                      )
                    ),
                  onSuccess: ({ key }) => Message.Created({ key }),
                })
              )
            ),
        })
      );
    },
    Toggled: (state, { isOpen }) =>
      state.evolve({ created: Option.none(), isOpen }),
  },
  view: (html, { created, flag, isOpen, refusal }) => {
    const { i18n } = html.reads;

    if (!canEdit(html.props.user, html.queries.members)) {
      return html.div.class("hidden");
    }

    return Dialog(html, {
      isOpen,
      children: (close) => [
        Form(html, {
          children: [
            ...NewFlagFields(html, {
              flag,
              i18n,
              onEdit: (edit) => Message.Edited({ edit }),
            }),
            Option.match(refusal, {
              onNone: () => false,
              onSome: (text) =>
                html.p
                  .attr("role", "alert")
                  .class("text-danger")
                  .children(i18n.text(text)),
            }),
            Option.match(created, {
              onNone: () => false,
              onSome: (flagKey) =>
                OpenWhenListed(html, {
                  props: {
                    flagKey,
                    projectId: html.props.projectId,
                    route: html.props.route,
                  },
                }),
            }),
            DialogActions(html).children(
              Button(html, { element: close }).children(
                i18n.text("createFlag.cancel")
              ),
              Button(html, {
                busy: html.isRunning(RunCreateFlag) || Option.isSome(created),
                type: "submit",
                variant: "primary",
              }).children(i18n.text("createFlag.submit"))
            ),
          ],
          element: html.form
            .ref(FormElement)
            .attr("novalidate", "")
            .class("mt-4 grid gap-4"),
          onSubmit: Message.Submitted(),
        }),
      ],
      description: i18n.text("createFlag.lead"),
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      title: i18n.text("createFlag.open"),
      trigger: (open) =>
        Button(html, { element: open }).children(
          Icon(html, "plus"),
          i18n.text("createFlag.open")
        ),
    });
  },
});

/**
 * The button that opens the form for a new flag, and then the page of that flag. The new flag is
 * off everywhere, and `user` looks after it. People who can only read the project see nothing.
 */
export const CreateFlag = CreateFlagNoDeps.pipe(
  Component.provide(RunCreateFlag.live)
);
