import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";

import {
  ChangeResultSchema,
  changeAccess,
} from "#dashboard/assistants/change-access.ts";
import { Subject } from "#dashboard/assistants/subject.ts";
import { ListAccess } from "#dashboard/projects/queries/project/list-access.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

import { SavedSchema } from "./last-saved.ts";
import { RunLimitAssistant } from "./run-limit-assistant.ts";
import { RunLimitToken } from "./run-limit-token.ts";

/** Changes what the assistant or the token can do, and says how that ended, when the change was sent, and when the answer came. One that is gone leaves the list when it loads again. */
export class SaveLimits extends Command.Service<SaveLimits>()(
  "assistants/SaveLimits",
  {
    args: { limits: AccessLimitsSchema, subject: Subject },
    group: ["subject"],
    invalidates: () => [ListAccess],
    success: Schema.Struct({
      ...Struct.pick(SavedSchema.fields, ["answeredAt", "sentAt"]),
      result: ChangeResultSchema,
    }),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const limitAssistant = yield* RunLimitAssistant;
      const limitToken = yield* RunLimitToken;

      return Effect.fnUntraced(function* ({ limits, subject }) {
        const sentAt = yield* Clock.currentTimeMillis;

        const result = yield* Match.value(subject).pipe(
          Match.tagsExhaustive({
            Assistant: ({ id }) => limitAssistant({ assistantId: id, limits }),
            Token: ({ id }) => limitToken({ accessTokenId: id, limits }),
          }),
          changeAccess
        );

        const answeredAt = yield* Clock.currentTimeMillis;

        return { answeredAt, result, sentAt };
      });
    })
  ).pipe(
    Layer.provide([changeLayer(RunLimitAssistant), changeLayer(RunLimitToken)])
  );
}
