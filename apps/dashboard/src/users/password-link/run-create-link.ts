import { UserRpcs } from "@louver/rpc/users";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { takeBackUnseen } from "../../session/take-back.ts";

/** Creates a link with which a user sets a new password. Their earlier links stop working. */
export class RunCreateLink extends UiRpc.CommandService<RunCreateLink>()(
  "users/RunCreateLink",
  {
    client: LouverClient,
    group: UserRpcs,
    invalidates: () => [ListPeople],
    tag: "users.createPasswordLink",
  }
) {
  static readonly live = this.toLayer(
    Effect.gen(function* () {
      const create = yield* RunCreateLink;

      return (args) =>
        takeBackUnseen(create(args), () => ({ name: "", thing: "link" }));
    })
  ).pipe(Layer.provide(changeLayer(this)));
}
