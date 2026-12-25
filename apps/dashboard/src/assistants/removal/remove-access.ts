import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";

import { changeLayer } from "../../session/change-layer.ts";
import { ListAccessTokens } from "../queries/list-access-tokens.ts";
import { ListAssistants } from "../queries/list-assistants.ts";
import { RunDeleteToken } from "./run-delete-token.ts";
import { RunDisconnect } from "./run-disconnect.ts";
import { Subject } from "./subject.ts";

/** Disconnects the assistant or deletes the token, and says whether it worked. It also works for one that is already gone. */
export class RemoveAccess extends Command.Service<RemoveAccess>()(
  "assistants/RemoveAccess",
  {
    args: { subject: Subject },
    group: ["subject"],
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
            Assistant: ({ id }) =>
              disconnect({ assistantId: id }).pipe(
                Effect.catchTag("AssistantNotFound", () => Effect.void)
              ),
            Token: ({ id }) =>
              deleteToken({ accessTokenId: id }).pipe(
                Effect.catchTag("AccessTokenNotFound", () => Effect.void)
              ),
          }),
          Effect.andThen(Query.invalidate(ListAccessTokens, ListAssistants)),
          Effect.as(true),
          Effect.orElseSucceed(() => false)
        );
    })
  ).pipe(
    Layer.provide([changeLayer(RunDeleteToken), changeLayer(RunDisconnect)])
  );
}
