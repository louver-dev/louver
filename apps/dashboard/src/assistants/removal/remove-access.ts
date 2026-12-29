import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";

import { changeLayer } from "../../session/change-layer.ts";
import { changeAccess, staleAccess } from "../change-access.ts";
import { Subject } from "../subject.ts";
import { RunDeleteToken } from "./run-delete-token.ts";
import { RunDisconnect } from "./run-disconnect.ts";

/** Disconnects the assistant or deletes the token, and says whether it worked. It also works for one that is already gone. */
export class RemoveAccess extends Command.Service<RemoveAccess>()(
  "assistants/RemoveAccess",
  {
    args: { subject: Subject },
    group: ["subject"],
    invalidates: staleAccess,
    success: Schema.Boolean,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const disconnect = yield* RunDisconnect;
      const deleteToken = yield* RunDeleteToken;

      return ({ subject }) =>
        Match.value(subject).pipe(
          Match.tagsExhaustive({
            Assistant: ({ id }) => disconnect({ assistantId: id }),
            Token: ({ id }) => deleteToken({ accessTokenId: id }),
          }),
          changeAccess
        );
    })
  ).pipe(
    Layer.provide([changeLayer(RunDeleteToken), changeLayer(RunDisconnect)])
  );
}
