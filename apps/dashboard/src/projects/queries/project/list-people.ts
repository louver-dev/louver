import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { freshForAMinute } from "#dashboard/api/fresh-for-a-minute.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** Everyone who can sign in to this installation. */
export class ListPeople extends UiRpc.QueryService<ListPeople>()(
  "people/ListPeople",
  {
    client: LouverClient,
    group: UserRpcs,
    staleTime: freshForAMinute,
    tag: "users.list",
  }
) {}
