import type { ProjectId } from "@louver/contracts/id";
import { ManagementRpcs } from "@louver/rpc/management";
import * as UiRpc from "effect/ui/UiRpc";

import { freshForAMinute } from "#dashboard/api/fresh-for-a-minute.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";

/** The environments of a project, the oldest first. */
export class ListEnvironments extends UiRpc.QueryService<ListEnvironments>()(
  "environments/ListEnvironments",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: freshForAMinute,
    tag: "environments.list",
  }
) {}

/** The `args` of `ListEnvironments` and of other queries for the project that a page shows. */
export const ofProject = ({
  props,
}: {
  readonly props: { readonly project: { readonly id: ProjectId } };
}) => ({ projectId: props.project.id });

/** Loads the environments again, after somebody created or deleted one. */
export const RefreshEnvironments = loadAgain(
  "environments/RefreshEnvironments",
  ListEnvironments
);
