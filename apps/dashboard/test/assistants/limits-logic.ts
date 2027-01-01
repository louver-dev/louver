import type { ProjectId } from "@louver/contracts/id";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import * as Option from "effect/Option";

import {
  LimitsChange,
  LimitsForm,
} from "#dashboard/assistants/limits/limits-form.ts";
import type { Projects } from "#dashboard/assistants/limits/limits-form.ts";

/** What the form sends after the user picks "Read only". They see only `projects`. */
export const afterReadOnly = (limits: AccessLimits, projects: Projects) =>
  LimitsForm.value(
    LimitsForm.change(
      LimitsForm.edit(limits),
      LimitsChange.PickedAccess({ readOnly: true })
    ),
    { isCurrent: true, rows: Option.some(projects) }
  );

/** What the form sends after the user takes a project away. They see only `projects`. */
export const without = (
  id: ProjectId,
  limits: AccessLimits,
  projects: Projects
) =>
  LimitsForm.value(
    LimitsForm.change(
      LimitsForm.edit(limits),
      LimitsChange.ToggledProject({ id })
    ),
    { isCurrent: true, rows: Option.some(projects) }
  );
