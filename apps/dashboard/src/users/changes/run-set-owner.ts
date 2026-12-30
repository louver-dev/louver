import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** Makes a user an owner, or takes that away. */
export class RunSetOwner extends UiRpc.CommandService<RunSetOwner>()(
  "users/RunSetOwner",
  { client: LouverClient, group: UserRpcs, tag: "users.setOwner" }
) {}
