import { ProjectIdSchema } from "@louver/contracts/id";
import { PeoplePurposeSchema } from "@louver/contracts/list/users/people";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Button, LinkButton } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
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

import { DialogForm } from "#dashboard/components/form/dialog-form.ts";
import {
  ChangeProblemSchema,
  changeProblem,
} from "#dashboard/projects/changes/change-problem.ts";
import { whyUnchangedIfAny } from "#dashboard/projects/changes/why-unchanged.ts";
import { PersonPicker } from "#dashboard/projects/components/picker/person-picker.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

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

const PersonSchema = Schema.Struct({ id: UserIdSchema, name: Schema.String });

const Message = UiSchema.TaggedEnum({
  FailedRunAddMember: { person: PersonSchema, problem: ChangeProblemSchema },
  FoundMember: { person: PersonSchema, role: ProjectRoleSchema },
  PickedPerson: { person: PersonSchema },
  PickedRole: { role: ProjectRoleSchema },
  RequestedClose: {},
  SubmittedForm: {},
  SucceededRunAddMember: { person: PersonSchema },
});

const FormElement = Html.ref("AddMemberForm", "form");

const start = () => ({
  hasTried: false,
  person: Option.none(),
  problem: Option.none(),
  role: "viewer" as const,
});

interface Picking {
  readonly person: Option.Option<typeof PersonSchema.Type>;
}

const isPicked = ({ person }: Picking, { id }: typeof PersonSchema.Type) =>
  Option.exists(person, (picked) => picked.id === id);

const withoutPerson = <Form extends Picking>(
  form: Form,
  person: typeof PersonSchema.Type
) => (isPicked(form, person) ? start() : form);

const isAsking = (
  {
    model,
    props,
  }: {
    readonly model: Picking;
    readonly props: { readonly isOpen: boolean };
  },
  person: typeof PersonSchema.Type
) => props.isOpen && isPicked(model, person);

const AddMemberNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasTried: Schema.Boolean,
    person: Schema.Option(PersonSchema),
    problem: Schema.Option(ChangeProblemSchema),
    role: ProjectRoleSchema,
  }),
  name: "AddMember",
  props: Schema.Struct({
    isEverybodyHere: Schema.Boolean,
    isOpen: Schema.Boolean,
    isOwner: Schema.Boolean,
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
    PickedPerson: (state, { person }) =>
      state.evolve({ person: Option.some(person) }),
    PickedRole: (state, { role }) => state.evolve({ role }),
    RequestedClose: (state) => state.set(start()).emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
      const { projectId } = state.props;
      const { person: picked, role } = state.model;

      const next = state.evolve({ hasTried: true, problem: Option.none() });

      return Option.match(picked, {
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
      });
    },
    SucceededRunAddMember: (state, { person }) =>
      state.set(withoutPerson(state.model, person)).emit(
        Events.AddedMember({
          isAsking: isAsking(state, person),
          name: person.name,
        })
      ),
  },
  view: (html, { hasTried, person, problem, role }) => {
    const { isEverybodyHere, isOpen, isOwner, projectId } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const fields = () => [
      PersonPicker(html, {
        key: "person",
        onEmit: {
          Picked: ({ label, value }) =>
            Message.PickedPerson({
              person: { id: UserIdSchema.make(value), name: label },
            }),
        },
        props: {
          error:
            hasTried && Option.isNone(person)
              ? texts.text("members.personMissing")
              : undefined,
          label: texts.text("members.person"),
          purpose: PeoplePurposeSchema.cases.NewMember.make({ projectId }),
          top: [],
          value: person.pipe(
            Option.map(({ id }) => id),
            Option.getOrElse(() => "")
          ),
        },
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
        isEverybodyHere &&
          DialogActions(html).children(
            Button(html, { element: close }).children(i18n.text("copy.done")),
            isOwner &&
              LinkButton(html, {
                href: AppRoute.Users.href(),
                variant: "primary",
              }).children(texts.text("members.toUsers"))
          ),
        !isEverybodyHere &&
          DialogForm(html, {
            close,
            i18n,
            children: fields(),
            formRef: FormElement,
            isBusy: Option.exists(person, ({ id }) =>
              html.isRunning(RunAddMember, { userId: id })
            ),
            onSubmit: Message.SubmittedForm(),
            problem: whyUnchangedIfAny(i18n, problem),
            submit: texts.text("members.submit"),
          }),
      ],
      description: texts.text(
        isEverybodyHere ? "members.everybody" : "members.addLead"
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
 * With `isEverybodyHere` nobody is left to add. Then it says so, and an owner gets a link to the users.
 */
export const AddMember = AddMemberNoDeps.pipe(
  Component.provide(changeLayer(RunAddMember))
);
