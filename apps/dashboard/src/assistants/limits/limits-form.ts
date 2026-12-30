import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { distinctNames } from "#dashboard/assistants/distinct-names.ts";

const LimitsFormSchema = Schema.Struct({
  chosen: Schema.Array(ProjectIdSchema),
  hasAllProjects: Schema.Boolean,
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

/** The projects that a user can choose from. */
export type Projects = readonly {
  readonly id: ProjectId;
  readonly key: EntityKey;
  readonly name: string;
}[];

/** The projects with a label that no two of them share. */
export const labelled = (projects: Projects) =>
  distinctNames(projects, ({ key }) => `(${key})`);

const edit = ({ projects, readOnly }: AccessLimits) => ({
  readOnly,
  chosen: projects === "all" ? [] : projects,
  hasAllProjects: projects === "all",
  isSubmitted: false,
});

/** What an assistant or a token can do at most, while a user chooses it. A new one can only read. */
export const LimitsForm = {
  edit,
  Schema: LimitsFormSchema,
  change: (form: LimitsFormState, change: typeof LimitsChange.Type) => ({
    ...form,
    ...LimitsChange.match(change, {
      PickedAccess: ({ readOnly }) => ({ readOnly }),
      ToggledAllProjects: () => ({
        hasAllProjects: !form.hasAllProjects,
        isSubmitted: false,
      }),
      ToggledProject: ({ id }) => ({
        chosen: Arr.contains(form.chosen, id)
          ? Arr.filter(form.chosen, (one) => one !== id)
          : Arr.append(form.chosen, id),
      }),
    }),
  }),
  init: () => edit({ projects: "all", readOnly: true }),
  submit: (form: LimitsFormState) => ({ ...form, isSubmitted: true }),
  /** The limits to send. There are none while the user has to choose a project. A chosen project that the user cannot see at the moment stays chosen. */
  value: (
    { chosen, hasAllProjects, readOnly }: LimitsFormState,
    projects: Projects
  ) =>
    hasAllProjects || Arr.some(projects, ({ id }) => Arr.contains(chosen, id))
      ? Option.some({
          readOnly,
          projects: hasAllProjects ? ("all" as const) : chosen,
        })
      : Option.none(),
};
