import { ProjectIdSchema } from "@louver/contracts/id";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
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
  AddedMember: { isAsking: Schema.Boolean, name: Schema.String },
  FoundMember: {
    isAsking: Schema.Boolean,
    name: Schema.String,
    role: ProjectRoleSchema,
  },
  RefusedMember: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedClose: {},
});

const Message = UiSchema.TaggedEnum({
  FailedRunAddMember: { person: OtherUserSchema, problem: ChangeProblemSchema },
  FoundMember: { person: OtherUserSchema, role: ProjectRoleSchema },
  PickedPerson: { userId: Schema.String },
  PickedRole: { role: ProjectRoleSchema },
  RequestedClose: {},
  SubmittedForm: {},
  SucceededRunAddMember: { person: OtherUserSchema },
});

const FormElement = Html.ref("AddMemberForm", "form");

const start = () => ({
  hasTried: false,
  problem: Option.none(),
  role: "viewer" as const,
  userId: "",
});

const withoutPerson = <F extends { readonly userId: string }>(
  form: F,
  { id }: typeof OtherUserSchema.Type
) => (form.userId === id ? start() : form);

const isAsking = (
  {
    model,
    props,
  }: {
    readonly model: { readonly userId: string };
    readonly props: { readonly isOpen: boolean };
  },
  { id }: typeof OtherUserSchema.Type
) => props.isOpen && model.userId === id;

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
    people: Schema.Array(OtherUserSchema),
    projectId: ProjectIdSchema,
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: start,
  update: {
    FailedRunAddMember: (state, { person, problem }) =>
      isAsking(state, person)
        ? state.evolve({ problem: Option.some(problem) })
        : state.emit(Events.RefusedMember({ name: person.name, problem })),
    FoundMember: (state, { person, role }) =>
      state.set(withoutPerson(state.model, person)).emit(
        Events.FoundMember({
          isAsking: isAsking(state, person),
          name: person.name,
          role,
        })
      ),
    PickedPerson: (state, { userId }) => state.evolve({ userId }),
    PickedRole: (state, { role }) => state.evolve({ role }),
    RequestedClose: (state) => state.set(start()).emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
      const { people, projectId } = state.props;
      const { role, userId } = state.model;

      const next = state.evolve({ hasTried: true, problem: Option.none() });

      return Option.match(
        Arr.findFirst(people, ({ id }) => id === userId),
        {
          onNone: () => next.run(focusInvalid(FormElement)),
          onSome: (person) =>
            next.run(
              RunAddMember.make({ projectId, role, userId: person.id }).pipe(
                Command.match({
                  onFailure: (error) =>
                    Predicate.isTagged(error, "AlreadyMember")
                      ? Message.FoundMember({ person, role: error.role })
                      : Message.FailedRunAddMember({
                          person,
                          problem: changeProblem(error),
                        }),
                  onSuccess: () => Message.SucceededRunAddMember({ person }),
                })
              )
            ),
        }
      );
    },
    SucceededRunAddMember: (state, { person }) =>
      state.set(withoutPerson(state.model, person)).emit(
        Events.AddedMember({
          isAsking: isAsking(state, person),
          name: person.name,
        })
      ),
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
            isBusy: Arr.some(
              people,
              ({ id }) =>
                id === userId && html.isRunning(RunAddMember, { userId: id })
            ),
            onSubmit: Message.SubmittedForm(),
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
      onToggle: () => Message.RequestedClose(),
      title: texts.text("members.add"),
    });
  },
});

/**
 * The form that gives a person their first role in a project, empty each time it opens. `FoundMember`
 * says that the person is already a member, and with which role. The person
 * can close the form while the server works, and pick somebody else. So only with `isAsking` the form
 * is still about the person of the event, and `RefusedMember` comes instead of a problem in the form.
 * `people` are those without a role. If there are none, it says so, and an owner gets a link to the users.
 */
export const AddMember = AddMemberNoDeps.pipe(
  Component.provide(changeLayer(RunAddMember, reloadSettings))
);
