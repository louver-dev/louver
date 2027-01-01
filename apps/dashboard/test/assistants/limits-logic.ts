import type { ProjectId } from "@louver/contracts/id";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { chosenState } from "#dashboard/assistants/limits/chosen-state.ts";
import type { KnownProjects } from "#dashboard/assistants/limits/chosen-state.ts";
import {
  LimitsChange,
  LimitsForm,
} from "#dashboard/assistants/limits/limits-form.ts";

const answersOf = (rows: KnownProjects["rows"]) => ({
  chosen: AsyncResult.initial(),
  newest: [],
  projects: AsyncResult.success({ rows, total: rows.length }),
});

const valueAfter = (
  limits: AccessLimits,
  change: typeof LimitsChange.Type,
  rows: KnownProjects["rows"]
) => {
  const form = LimitsForm.change(LimitsForm.edit(limits), change);

  return LimitsForm.value(form, chosenState(form, answersOf(rows)));
};

/** What the form sends after the user picks "Read only". They see only `rows`. */
export const afterReadOnly = (
  limits: AccessLimits,
  rows: KnownProjects["rows"]
) => valueAfter(limits, LimitsChange.PickedAccess({ readOnly: true }), rows);

/** What the form sends after the user takes a project away. They see only `rows`. */
export const without = (
  id: ProjectId,
  limits: AccessLimits,
  rows: KnownProjects["rows"]
) => valueAfter(limits, LimitsChange.ToggledProject({ id }), rows);
