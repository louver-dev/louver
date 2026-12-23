import { Context, Schema } from "effect";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema,
  HttpApiSecurity,
} from "effect/http-api";

import { EvaluationContextSchema } from "#contracts/model/context.ts";
import { RulesetSchema } from "#contracts/model/ruleset.ts";
import type { AuthenticatedKeySchema } from "#contracts/sdk/key.ts";
import { SdkKeyRejected, ServerKeyRequired } from "#contracts/sdk/secret.ts";
import { ServedFlagsSchema } from "#contracts/sdk/served-flags.ts";

export class CurrentSdkKey extends Context.Service<
  CurrentSdkKey,
  typeof AuthenticatedKeySchema.Type
>()("@louver/contracts/sdk/api/CurrentSdkKey") {}

export class SdkKeyAuth extends HttpApiMiddleware.Service<
  SdkKeyAuth,
  { provides: CurrentSdkKey }
>()("@louver/contracts/sdk/api/SdkKeyAuth", {
  error: SdkKeyRejected.pipe(HttpApiSchema.status("Unauthorized")),
  requiredForClient: true,
  security: { bearer: HttpApiSecurity.bearer },
}) {}

const keepAlive = "15 seconds";

/** The HTTP API for the SDKs. Both streams start with the current state and end when somebody deletes the SDK key. */
export const SdkApi = HttpApi.make("louver-sdk").add(
  HttpApiGroup.make("sdk", { topLevel: true })
    .add(
      HttpApiEndpoint.get("rulesets", "/rulesets", {
        error: ServerKeyRequired.pipe(HttpApiSchema.status("Forbidden")),
        success: HttpApiSchema.StreamSse({ data: RulesetSchema, keepAlive }),
      }),
      HttpApiEndpoint.post("flags", "/flags", {
        payload: Schema.Struct({ context: EvaluationContextSchema }),
        success: HttpApiSchema.StreamSse({
          data: ServedFlagsSchema,
          keepAlive,
        }),
      })
    )
    .middleware(SdkKeyAuth)
    .prefix("/louver/sdk")
);
