import type { AccessLimits } from "@louver/contracts/user/access-limits";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { AuthClient } from "#dashboard/api/services/auth-client.ts";
import type { AuthFailure } from "#dashboard/api/services/auth-client.ts";

const ClientSchema = Schema.Struct({
  client_id: Schema.URLFromString,
  client_name: Schema.String,
});

/** What an assistant says about itself. Only the website is sure, because the server read the name from there. */
export const ApplicantSchema = Schema.Struct({
  name: Schema.String,
  website: Schema.String,
});

/** The answer of a user to an assistant that asks for access. */
export class Consent extends Context.Service<
  Consent,
  {
    /** Lets the assistant act for the user within `limits`, or refuses it without them. Returns the address that leads back to the assistant. It fails with `Rejected` if `query`, the part of the page address after the `?`, is not a request that the server signed in the last ten minutes. */
    readonly answer: (input: {
      readonly limits: Option.Option<AccessLimits>;
      readonly query: string;
    }) => Effect.Effect<string, typeof AuthFailure.Type>;

    /** Fails with `Rejected` if the server does not know the assistant. */
    readonly findApplicant: (
      clientId: string
    ) => Effect.Effect<typeof ApplicantSchema.Type, typeof AuthFailure.Type>;
  }
>()("@louver/dashboard/assistants/services/consent") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { get, post } = yield* AuthClient;

      return {
        answer: ({ limits, query }) =>
          post("/oauth2/consent", {
            body: Option.match(limits, {
              onNone: () => ({ accept: false, oauth_query: query }),
              onSome: (chosen) => ({
                accept: true,
                limits: { ...chosen },
                oauth_query: query,
              }),
            }),
            success: Schema.Struct({ url: Schema.String }),
          }).pipe(Effect.map(({ url }) => url)),

        findApplicant: (clientId) =>
          get("/oauth2/public-client", {
            query: { client_id: clientId },
            success: ClientSchema,
          }).pipe(
            Effect.map(({ client_id: { host }, client_name: name }) => ({
              name,
              website: host,
            }))
          ),
      };
    })
  ).pipe(Layer.provide(AuthClient.layer));
}
