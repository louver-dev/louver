import { UserRpcs } from "@louver/rpc/users";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { ListUsers } from "#dashboard/projects/queries/project/list-users.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

import { tellUnseenLink } from "./tell-unseen-link.ts";

/** Creates a link with which a user sets a new password. Their earlier links stop working. */
export class RunCreateLink extends UiRpc.CommandService<RunCreateLink>()(
  "users/RunCreateLink",
  {
    client: LouverClient,
    group: UserRpcs,
    invalidates: () => [ListPeople, ListUsers],
    tag: "users.createPasswordLink",
  }
) {
  static readonly live = this.toLayer(
    Effect.map(RunCreateLink, tellUnseenLink)
  ).pipe(Layer.provide(changeLayer(this)));
}
