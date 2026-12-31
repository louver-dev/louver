import { UserRpcs } from "@louver/rpc/users";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { ListUsers } from "#dashboard/projects/queries/project/list-users.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { tellUnseenLink } from "#dashboard/users/password-link/tell-unseen-link.ts";

/** Creates a user and the link with which they set their first password. */
export class RunCreateUser extends UiRpc.CommandService<RunCreateUser>()(
  "users/RunCreateUser",
  {
    client: LouverClient,
    group: UserRpcs,
    invalidates: () => [ListPeople, ListUsers],
    tag: "users.create",
  }
) {
  static readonly live = this.toLayer(
    Effect.map(RunCreateUser, tellUnseenLink)
  ).pipe(Layer.provide(changeLayer(this)));
}
