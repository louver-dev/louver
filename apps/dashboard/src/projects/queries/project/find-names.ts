import { UserRpcs } from "@louver/rpc/users";
import * as UiRpc from "effect/ui/UiRpc";

import { freshForAMinute } from "#dashboard/api/fresh-for-a-minute.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** The names of a few people. Somebody who does not exist any more is missing. */
export class FindNames extends UiRpc.QueryService<FindNames>()(
  "people/FindNames",
  {
    client: LouverClient,
    group: UserRpcs,
    staleTime: freshForAMinute,
    tag: "users.names",
  }
) {}
