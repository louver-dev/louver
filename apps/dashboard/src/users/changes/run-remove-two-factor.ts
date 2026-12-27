import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Lets a user who lost the authenticator app sign in with only the password again. */
export class RunRemoveTwoFactor extends UiRpc.CommandService<RunRemoveTwoFactor>()(
  "users/RemoveTwoFactor",
  { client: LouverClient, group: UserRpcs, tag: "users.removeTwoFactor" }
) {}
