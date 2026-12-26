import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import {
  SdkKeyRejected,
  ServerKeyRequired,
} from "@louver/contracts/sdk/secret";
import { ServedFlagsSchema } from "@louver/contracts/sdk/served-flags";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import * as HttpApiSecurity from "effect/http-api/HttpApiSecurity";
import * as Schema from "effect/Schema";

import type { CurrentSdkKey } from "./current-key.ts";

export class SdkKeyAuth extends HttpApiMiddleware.Service<
  SdkKeyAuth,
  { provides: CurrentSdkKey }
>()("@louver/api/sdk/contract/SdkKeyAuth", {
  error: SdkKeyRejected.pipe(HttpApiSchema.status("Unauthorized")),
  requiredForClient: true,
  security: { bearer: HttpApiSecurity.bearer },
}) {}

/** A quiet stream sends a comment after this time. */
export const keepAlive = "15 seconds";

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
