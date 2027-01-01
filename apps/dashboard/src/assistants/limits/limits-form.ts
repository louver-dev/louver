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

/** The projects that a user can choose from, or why they are not there yet. Without `isCurrent`, they can be too old. */
export interface LoadedProjects {
  readonly hasFailed: boolean;
  readonly isCurrent: boolean;
  readonly isWaiting: boolean;
  readonly rows: Option.Option<Projects>;
}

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
  /** How many of the chosen projects the user cannot see. */
  hiddenIn: ({ chosen, hasAllProjects }: LimitsFormState, rows: Projects) =>
    hasAllProjects
      ? 0
      : Arr.countBy(
          chosen,
          (wanted) => !Arr.some(rows, ({ id }) => id === wanted)
        ),
  init: () => edit({ projects: "all", readOnly: true }),
  submit: (form: LimitsFormState) => ({ ...form, isSubmitted: true }),
  /** The limits to send. There are none while the projects are not there or too old, or while the user has to choose one. A chosen project that the user cannot see at the moment stays chosen. */
  value: (
    { chosen, hasAllProjects, readOnly }: LimitsFormState,
    { isCurrent, rows }: Pick<LoadedProjects, "isCurrent" | "rows">
  ) =>
    rows.pipe(
      Option.filter(
        (known) =>
          isCurrent &&
          (hasAllProjects ||
            Arr.some(known, ({ id }) => Arr.contains(chosen, id)))
      ),
      Option.map(() => ({
        readOnly,
        projects: hasAllProjects ? ("all" as const) : chosen,
      }))
    ),
};
