import { ProjectIdSchema } from "@louver/contracts/id";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import type { ChosenState } from "./chosen-state.ts";

const LimitsFormSchema = Schema.Struct({
  chosen: Schema.Array(ProjectIdSchema),
  hasAllProjects: Schema.Boolean,
  early: Schema.Option(Schema.Finite),
  isSubmitted: Schema.Boolean,
  readOnly: Schema.Boolean,
});

export type LimitsFormState = typeof LimitsFormSchema.Type;

/** What a user can do with the fields for the limits. */
export const LimitsChange = UiSchema.TaggedEnum({
  PickedAccess: { readOnly: Schema.Boolean },
  ToggledAllProjects: {},
  ToggledProject: { id: ProjectIdSchema },
});

const edit = ({ projects, readOnly }: AccessLimits) => ({
  readOnly,
  chosen: projects === "all" ? [] : Arr.dedupe(projects),
  hasAllProjects: projects === "all",
  early: Option.none(),
  isSubmitted: false,
});

const limitsOf = (form: LimitsFormState) => ({
  projects: form.hasAllProjects ? ("all" as const) : form.chosen,
  readOnly: form.readOnly,
});

const inAnyOrder = ({ projects, readOnly }: AccessLimits) => ({
  projects: projects === "all" ? projects : HashSet.fromIterable(projects),
  readOnly,
});

/** What an assistant or a token can do at most, while a user chooses it. A new one can only read. */
export const LimitsForm = {
  /** Starts with these limits. */
  edit,
  Schema: LimitsFormSchema,
  change: (form: LimitsFormState, change: typeof LimitsChange.Type) => ({
    ...form,
    ...LimitsChange.match(change, {
      PickedAccess: ({ readOnly }) => ({ readOnly }),
      ToggledAllProjects: () => ({
        early: Option.none(),
        hasAllProjects: !form.hasAllProjects,
        isSubmitted: false,
      }),
      ToggledProject: ({ id }) => ({
        chosen: Arr.contains(form.chosen, id)
          ? Arr.filter(form.chosen, (one) => one !== id)
          : Arr.append(form.chosen, id),
        early: Option.none(),
      }),
    }),
  }),
  /** Whether the form has these limits in it. The order of the projects does not matter. */
  holds: (form: LimitsFormState, limits: AccessLimits) =>
    Equal.equals(inAnyOrder(limitsOf(form)), inAnyOrder(limits)),
  init: () => edit({ projects: "all", readOnly: true }),
  /** Whether the user wanted to send the form during the check that still runs. */
  isEarly: ({ early }: LimitsFormState, { check, isCurrent }: ChosenState) =>
    !isCurrent && Option.exists(early, (pressedIn) => check <= pressedIn),
  /** The form after Back. Nobody pressed anything since then, so no press was too early. */
  restore: (form: LimitsFormState) => ({ ...form, early: Option.none() }),
  /** The user wants to send the form. If that is too early, it remembers which check runs. */
  submit: (form: LimitsFormState, { check, isCurrent }: ChosenState) => ({
    ...form,
    early: Option.liftPredicate(check, () => !isCurrent),
    isSubmitted: true,
  }),
  /** The limits to send. There are none while the answers are not there or too old, or while the user has to choose a project. A chosen project that the user cannot see at the moment stays chosen. */
  value: (form: LimitsFormState, { isCurrent, isEnough }: ChosenState) =>
    Option.liftPredicate(limitsOf(form), () => isCurrent && isEnough),
};
