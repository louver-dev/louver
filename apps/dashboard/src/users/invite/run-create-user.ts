import { UserRpcs } from "@louver/rpc/users";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { takeBackUnseen } from "../../session/take-back.ts";

/** Creates a user and the link with which they set their first password. */
export class RunCreateUser extends UiRpc.CommandService<RunCreateUser>()(
  "users/RunCreateUser",
  {
    client: LouverClient,
    group: UserRpcs,
    invalidates: () => [ListPeople],
    tag: "users.create",
  }
) {
  static readonly live = this.toLayer(
    Effect.gen(function* () {
      const create = yield* RunCreateUser;

      return (args) =>
        takeBackUnseen(create(args), () => ({ name: "", thing: "link" }));
    })
  ).pipe(Layer.provide(changeLayer(this)));
}
