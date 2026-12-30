import { ProjectIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EntityKeySchema } from "@louver/contracts/key";
import { UserSchema } from "@louver/contracts/user/user";
import { Dialog } from "@louver/ui/dialog";
import { focusInvalid } from "@louver/ui/form";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { AddButton } from "../../components/form/add-button.ts";
import { DialogForm } from "../../components/form/dialog-form.ts";
import { canEdit } from "../../projects/can-edit.ts";
import { ListMembers, roleArgs } from "../../projects/queries/list-members.ts";
import { AppRoute, flagRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { FlagForm } from "../flag-form.ts";
import { FlagFields } from "./flag-fields.ts";
import { focusAfter } from "./focus-after.ts";
import {
  RefusalSchema,
  refusalOf,
  refusalText,
  refuseForm,
} from "./refusal.ts";
import { RunCreateFlag } from "./run-create-flag.ts";

const Message = UiSchema.TaggedEnum({
  EditedForm: { edit: FlagForm.Edit },
  FailedRunCreateFlag: { refusal: RefusalSchema },
  FoundInvalidFlag: { issues: InvalidFlag.fields.issues },
  FoundKeyTaken: {},
  SubmittedForm: {},
  SucceededRunCreateFlag: { key: EntityKeySchema },
  Toggled: { isOpen: Schema.Boolean },
});

const FormElement = Html.ref("CreateFlagForm", "form");

const start = () => ({
  form: FlagForm.empty(),
  isOpen: false,
  isSaving: false,
  refusal: Option.none(),
});

const CreateFlagNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    form: FlagForm.Schema,
    isOpen: Schema.Boolean,
    isSaving: Schema.Boolean,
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
      args: ({ props }) => roleArgs(props.user, props.projectId),
      query: ListMembers,
    },
  },
  reads: { i18n: Texts },
  restore: (model) => (model.isOpen && !model.isSaving ? model : start()),
}).make({
  init: start,
  update: {
    EditedForm: (state, { edit }) =>
      state.model.isSaving
        ? state.model
        : state
            .evolve({ form: FlagForm.edit(edit) })
            .run(...focusAfter(state, edit)),
    FailedRunCreateFlag: (state, { refusal }) =>
      state.evolve({ isSaving: false, refusal: Option.some(refusal) }),
    FoundInvalidFlag: (state, { issues }) =>
      state
        .evolve({ ...refuseForm(state.model.form, issues), isSaving: false })
        .run(focusInvalid(FormElement)),
    FoundKeyTaken: (state) =>
      state
        .evolve({ form: FlagForm.refuseKey, isSaving: false })
        .run(focusInvalid(FormElement)),
    SubmittedForm: (state) => {
      if (state.model.isSaving) {
        return state.model;
      }

      const { projectId, user } = state.props;
      const form = FlagForm.submit(state.model.form);
      const next = state.evolve({ form, refusal: Option.none() });

      return FlagForm.details(form).pipe(
        Option.match({
          onNone: () => next,
          onSome: (details) =>
            next.evolve({ isSaving: true }).run(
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
                        Message.FoundInvalidFlag({ issues })
                      ),
                      Match.orElse((other) =>
                        Message.FailedRunCreateFlag({
                          refusal: refusalOf(other, "details.adminsOnly"),
                        })
                      )
                    ),
                  onSuccess: ({ key }) =>
                    Message.SucceededRunCreateFlag({ key }),
                })
              )
            ),
        })
      );
    },
    SucceededRunCreateFlag: (state, { key }) => {
      const { params, search } = state.props.route;

      return state.model.isOpen
        ? state.run(
            Router.push(
              AppRoute,
              flagRoute({
                search,
                flagKey: key,
                projectKey: params.projectKey,
              })
            ).pipe(Command.asNoop)
          )
        : state.set(start());
    },
    Toggled: (state, { isOpen }) =>
      isOpen || state.model.isSaving
        ? state.evolve({ isOpen })
        : state.set(start()),
  },
  view: (html, { form, isOpen, isSaving, refusal }) => {
    const { i18n } = html.reads;

    if (!canEdit(html.props.user, html.queries.members)) {
      return html.div.class("hidden");
    }

    return Dialog(html, {
      isOpen,
      children: (close) => [
        DialogForm(html, {
          close,
          i18n,
          children: [
            html.div.class("grid gap-4", isSaving && "opacity-60").children(
              FlagFields(html, {
                form,
                i18n,
                onEdit: (edit) => Message.EditedForm({ edit }),
              })
            ),
          ],
          formRef: FormElement,
          isBusy: isSaving,
          onSubmit: Message.SubmittedForm(),
          problem: refusal.pipe(
            Option.map((why) => refusalText(i18n, why, [])),
            Option.getOrUndefined
          ),
          submit: i18n.text("createFlag.submit"),
        }),
      ],
      description: i18n.text("createFlag.lead"),
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      title: i18n.text("createFlag.open"),
      trigger: (open) =>
        AddButton(html, {
          element: open,
          label: i18n.text("createFlag.open"),
        }),
    });
  },
});

/**
 * The button that opens the form for a new flag, and then the page of that flag. The new flag is
 * off everywhere, and `user` looks after it. From the press until the page of the flag opens, the
 * form takes no more changes, because they would get lost. A person who closes the form gives up
 * what they typed, unless the server still works on it. People who can only read the project see
 * nothing.
 */
export const CreateFlag = CreateFlagNoDeps.pipe(
  Component.provide(RunCreateFlag.live)
);
