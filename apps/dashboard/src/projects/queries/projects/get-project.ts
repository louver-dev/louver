import { ManagementRpcs } from "@louver/rpc/management";
import * as Option from "effect/Option";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The project with a key. It is missing if there is none that the signed-in user can see. Each page that comes to a missing project asks again, because it can be there by now. */
export class GetProject extends UiRpc.QueryService<GetProject>()(
  "projects/GetProject",
  {
    client: LouverClient,
    group: ManagementRpcs,
    staleTime: ({ value: { project } }) =>
      Option.isSome(project) ? "1 minute" : 0,
    tag: "projects.byKey",
  }
) {}
