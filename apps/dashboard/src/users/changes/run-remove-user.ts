import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Removes a user with everything that lets them in. */
export class RunRemoveUser extends UiRpc.CommandService<RunRemoveUser>()(
  "users/RunRemoveUser",
  { client: LouverClient, group: UserRpcs, tag: "users.remove" }
) {}
