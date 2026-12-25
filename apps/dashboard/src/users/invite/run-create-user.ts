import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";

/** Creates a user and the link with which they set their first password. */
export class RunCreateUser extends UiRpc.CommandService<RunCreateUser>()(
  "users/CreateUser",
  {
    client: LouverClient,
    group: UserRpcs,
    invalidates: () => [ListPeople],
    tag: "users.create",
  }
) {}
