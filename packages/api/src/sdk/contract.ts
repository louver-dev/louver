import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import { RulesetUpdateSchema } from "@louver/contracts/ruleset/ruleset";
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

const rejected = SdkKeyRejected.pipe(HttpApiSchema.status("Unauthorized"));

export class SdkKeyAuth extends HttpApiMiddleware.Service<
  SdkKeyAuth,
  { provides: CurrentSdkKey }
>()("@louver/api/sdk/contract/SdkKeyAuth", {
  error: rejected,
  requiredForClient: true,
  security: { bearer: HttpApiSecurity.bearer },
}) {}

/** A quiet stream sends a comment after this time. */
export const keepAlive = "15 seconds";

const FlagsRequest = Schema.Struct({
  context: EvaluationContextSchema,
  sdkKey: Schema.RedactedFromValue(Schema.String),
});

/** The HTTP API for the SDKs. A browser sends its key in a body of plain text, so it does not have to ask first if it may send the request. Both streams start with the current state and end when somebody deletes the SDK key. After a change, `rulesets` sends everything again. If a client sends the header `louver-changes-only: true`, it gets only what is different from the event before. Such an event has the property `removed`, with the keys of the flags and segments that are gone. An event without `removed` always has everything, also in the middle of a stream. */
export const SdkApi = HttpApi.make("louver-sdk").add(
  HttpApiGroup.make("sdk", { topLevel: true })
    .add(
      HttpApiEndpoint.get("rulesets", "/rulesets", {
        error: ServerKeyRequired.pipe(HttpApiSchema.status("Forbidden")),
        headers: Schema.Struct({
          "louver-changes-only": Schema.optionalKey(
            Schema.Literals(["false", "true"])
          ),
        }),
        success: HttpApiSchema.StreamSse({
          data: RulesetUpdateSchema,
          keepAlive,
        }),
      }).middleware(SdkKeyAuth),
      HttpApiEndpoint.post("flags", "/flags", {
        error: rejected,
        payload: Schema.fromJsonString(FlagsRequest).pipe(
          HttpApiSchema.asText()
        ),
        success: HttpApiSchema.StreamSse({
          data: ServedFlagsSchema,
          keepAlive,
        }),
      })
    )
    .prefix("/louver/sdk")
);
