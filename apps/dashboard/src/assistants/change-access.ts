import { AccessTokenNotFound } from "@louver/contracts/user/access-token";
import { AssistantNotFound } from "@louver/contracts/user/assistant";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const isGone = Schema.is(
  Schema.Union([AccessTokenNotFound, AssistantNotFound])
);

/** How a change of an assistant or a token ended. It is `gone` if somebody removed it before, and the change `failed` if nobody knows whether it worked. */
export const ChangeResultSchema = Schema.Literals(["done", "failed", "gone"]);

/** Runs a change of an assistant or a token, and says how it ended. */
export const changeAccess = <A, E, R>(change: Effect.Effect<A, E, R>) =>
  change.pipe(
    Effect.as("done" as const),
    Effect.catchIf(isGone, () => Effect.succeed("gone" as const)),
    Effect.orElseSucceed(() => "failed" as const)
  );
