import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Creates a link with which a user sets a new password. Their earlier links stop working. */
export class RunCreateLink extends UiRpc.CommandService<RunCreateLink>()(
  "users/CreateLink",
  { client: LouverClient, group: UserRpcs, tag: "users.createPasswordLink" }
) {}
