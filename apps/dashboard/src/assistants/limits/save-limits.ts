import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Command from "effect/ui/Command";

import {
  ChangeResultSchema,
  changeAccess,
} from "#dashboard/assistants/change-access.ts";
import { Subject } from "#dashboard/assistants/subject.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { staleAccess } from "#dashboard/session/queries/access.ts";

import { RunLimitAssistant } from "./run-limit-assistant.ts";
import { RunLimitToken } from "./run-limit-token.ts";

/** Changes what the assistant or the token can do, and says how that ended. One that is gone leaves the list when it loads again. */
export class SaveLimits extends Command.Service<SaveLimits>()(
  "assistants/SaveLimits",
  {
    args: { limits: AccessLimitsSchema, subject: Subject },
    group: ["subject"],
    invalidates: staleAccess,
    success: ChangeResultSchema,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const limitAssistant = yield* RunLimitAssistant;
      const limitToken = yield* RunLimitToken;

      return ({ limits, subject }) =>
        Match.value(subject).pipe(
          Match.tagsExhaustive({
            Assistant: ({ id }) => limitAssistant({ assistantId: id, limits }),
            Token: ({ id }) => limitToken({ accessTokenId: id, limits }),
          }),
          changeAccess
        );
    })
  ).pipe(
    Layer.provide([changeLayer(RunLimitAssistant), changeLayer(RunLimitToken)])
  );
}
