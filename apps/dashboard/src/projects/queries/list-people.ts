import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

/** Everyone who can sign in to this installation. */
export class ListPeople extends UiRpc.QueryService<ListPeople>()(
  "people/ListPeople",
  {
    client: LouverClient,
    group: UserRpcs,
    staleTime: "1 minute",
    tag: "users.list",
  }
) {}
