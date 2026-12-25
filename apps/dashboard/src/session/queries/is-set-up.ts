import { SetupRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Whether the installation has an owner already. */
export class IsSetUp extends UiRpc.QueryService<IsSetUp>()("session/IsSetUp", {
  client: LouverClient,
  group: SetupRpcs,
  staleTime: "1 minute",
  tag: "setup.isDone",
}) {}
