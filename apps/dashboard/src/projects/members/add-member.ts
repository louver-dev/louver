import { ProjectIdSchema } from "@louver/contracts/id";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { UserSchema } from "@louver/contracts/user/user";
import { Button, LinkButton } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { SelectField } from "@louver/ui/field";
import { focusInvalid } from "@louver/ui/form";
import { RadioList } from "@louver/ui/radio-list";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { DialogForm } from "../../components/form/dialog-form.ts";
import { AppRoute } from "../../routes.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import {
  ChangeProblemSchema,
  changeProblem,
  reloadSettings,
  whyUnchanged,
} from "../changes/change-problem.ts";
import { RunAddMember } from "./run-add-member.ts";

const Events = UiSchema.TaggedEnum({
  Added: { name: Schema.String },
  Closed: {},
  FoundMember: { name: Schema.String, role: ProjectRoleSchema },
});

const Message = UiSchema.TaggedEnum({
  Added: { name: Schema.String },
  Closed: {},
  Failed: { problem: ChangeProblemSchema },
  FoundMember: { name: Schema.String, role: ProjectRoleSchema },
  PickedPerson: { userId: Schema.String },
  PickedRole: { role: ProjectRoleSchema },
  Submitted: {},
});

const FormElement = Html.ref("AddMemberForm", "form");

const start = () => ({
  hasTried: false,
  problem: Option.none(),
  role: "viewer" as const,
  userId: "",
});

const AddMemberNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasTried: Schema.Boolean,
    problem: Schema.Option(ChangeProblemSchema),
    role: ProjectRoleSchema,
    userId: Schema.String,
  }),
  name: "AddMember",
  props: Schema.Struct({
    isOwner: Schema.Boolean,
    isOpen: Schema.Boolean,
    people: Schema.Array(UserSchema),
    projectId: ProjectIdSchema,
  }),
  reads: { i18n: Texts },
}).make({
  init: start,
  update: {
    Added: (state, { name }) => state.set(start()).emit(Events.Added({ name })),
    Closed: (state) =>
      state.evolve({ problem: Option.none() }).emit(Events.Closed()),
    Failed: (state, { problem }) =>
      state.evolve({ problem: Option.some(problem) }),
    FoundMember: (state, { name, role }) =>
      state.set(start()).emit(Events.FoundMember({ name, role })),
    PickedPerson: (state, { userId }) => state.evolve({ userId }),
    PickedRole: (state, { role }) => state.evolve({ role }),
    Submitted: (state) => {
      const { people, projectId } = state.props;
      const { role, userId } = state.model;

      const next = state.evolve({ hasTried: true, problem: Option.none() });

      return Option.match(
        Arr.findFirst(people, ({ id }) => id === userId),
        {
          onNone: () => next.run(focusInvalid(FormElement)),
          onSome: ({ id, name }) =>
            next.run(
              RunAddMember.make({ projectId, role, userId: id }).pipe(
                Command.match({
                  onFailure: (error) =>
                    Predicate.isTagged(error, "AlreadyMember")
                      ? Message.FoundMember({ name, role: error.role })
                      : Message.Failed({ problem: changeProblem(error) }),
                  onSuccess: () => Message.Added({ name }),
                })
              )
            ),
        }
      );
    },
  },
  view: (html, { hasTried, problem, role, userId }) => {
    const { isOpen, isOwner, people } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);
    const isPicked = Arr.some(people, ({ id }) => id === userId);
    const hasNobody = Arr.isReadonlyArrayEmpty(people);

    const fields = () => [
      SelectField(html, {
        error:
          hasTried && !isPicked
            ? texts.text("members.personMissing")
            : undefined,
        items: [
          { label: texts.text("members.pick"), value: "" },
          ...Arr.map(people, ({ email, id, name }) => ({
            label: `${name} (${email})`,
            value: id,
          })),
        ],
        key: "person",
        label: texts.text("members.person"),
        onPick: (picked) => Message.PickedPerson({ userId: picked }),
        value: isPicked ? userId : "",
      }),
      RadioList(html, {
        items: Arr.map(ProjectRoleSchema.literals, (value) => ({
          hint: texts.text(`members.${value}Hint`),
          label: texts.text(`members.roles.${value}`),
          value,
        })),
        label: texts.text("members.role"),
        name: "new-member-role",
        onPick: (picked) => Message.PickedRole({ role: picked }),
        value: role,
      }),
    ];

    return Dialog(html, {
      isOpen,
      children: (close) => [
        hasNobody &&
          DialogActions(html).children(
            Button(html, { element: close }).children(i18n.text("copy.done")),
            isOwner &&
              LinkButton(html, {
                href: AppRoute.Users.href(),
                variant: "primary",
              }).children(texts.text("members.toUsers"))
          ),
        !hasNobody &&
          DialogForm(html, {
            close,
            i18n,
            children: fields(),
            formRef: FormElement,
            isBusy: html.isRunning(RunAddMember),
            onSubmit: Message.Submitted(),
            problem: problem.pipe(
              Option.map((why) => whyUnchanged(i18n, why)),
              Option.getOrUndefined
            ),
            submit: texts.text("members.submit"),
          }),
      ],
      description: texts.text(
        hasNobody ? "members.everybody" : "members.addLead"
      ),
      onToggle: () => Message.Closed(),
      title: texts.text("members.add"),
    });
  },
});

/**
 * The form that gives a person their first role in a project. It keeps the choice until the server
 * took it. `FoundMember` says that the person is already a member, and with which role. `people` are those without a role. If there are none, it says so, and an owner gets a
 * link to the users.
 */
export const AddMember = AddMemberNoDeps.pipe(
  Component.provide(changeLayer(RunAddMember, reloadSettings))
);
