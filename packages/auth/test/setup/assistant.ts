import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { noLimits } from "@louver/contracts/user/access-limits";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import type * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const clientId = "https://assistant.test/client.json";
const redirectUri = "http://127.0.0.1:33418/callback";

/** What an assistant publishes about itself at its client id. */
export const description = {
  client_id: clientId,
  client_name: "The assistant",
  grant_types: ["authorization_code", "refresh_token"],
  redirect_uris: [redirectUri],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};

/** An assistant that signs its requests. Its website also has the keys for that. */
export const signingAssistant = {
  id: "https://signing.test/client.json",
  keys: "https://signing.test/keys.json",
};

const describe = (url: string) =>
  url === signingAssistant.id
    ? {
        ...description,
        client_id: url,
        jwks_uri: signingAssistant.keys,
        token_endpoint_auth_method: "private_key_jwt",
      }
    : { ...description, client_id: url };

const answerAtOnce = (_url: string) => Effect.void;

const website = { answer: answerAtOnce, isDown: false, lifetime: 3600 };

const reversal = "\u202E";

/** Every address that Louver fetches describes an assistant with that address. Its name tries to reverse the text around it. */
export const AssistantWebsite = Layer.succeed(
  FetchHttpClient.Fetch,
  (input) => {
    const { url } = new Request(input);

    return website.answer(url).pipe(
      Effect.map(() =>
        website.isDown
          ? new Response(undefined, {
              status: HttpStatus.fromLiteral("ServiceUnavailable"),
            })
          : Response.json(
              {
                ...describe(url),
                client_name: `${reversal}${description.client_name}`,
              },
              { headers: { "cache-control": `max-age=${website.lifetime}` } }
            )
      ),
      Effect.runPromise
    );
  }
);

/** Louver must ask the website of the assistant each time. After `hold`, it answers requests for `address` only after `answer`, and `asked` ends when Louver asks for that. */
export const slowWebsite = Effect.acquireRelease(
  Effect.gen(function* () {
    const asked = yield* Deferred.make<undefined>();
    const answered = yield* Deferred.make<undefined>();

    website.lifetime = 0;

    return {
      answer: Deferred.succeed(answered, undefined),
      asked: Deferred.await(asked),
      hold: (address = clientId) =>
        Effect.sync(() => {
          website.answer = (url) =>
            url === address
              ? Deferred.succeed(asked, undefined).pipe(
                  Effect.andThen(Deferred.await(answered))
                )
              : Effect.void;
        }),
    };
  }),
  ({ answer }) =>
    Effect.andThen(
      answer,
      Effect.sync(() => {
        website.answer = answerAtOnce;

        website.lifetime = 3600;
      })
    )
);

/** The website of the assistant answers no request until the test ends. */
export const websiteOutage = Effect.acquireRelease(
  Effect.sync(() => {
    website.isDown = true;
  }),
  () =>
    Effect.sync(() => {
      website.isDown = false;
    })
);

const pkce = {
  challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
};

/** An answer that leads the browser to another address. */
export const Redirect = Schema.Struct({ url: Schema.String });

export const Tokens = Schema.Struct({
  access_token: Schema.Redacted(Schema.String),
  refresh_token: Schema.String.pipe(Schema.Redacted, Schema.optionalKey),
  token_type: Schema.Literal("Bearer"),
});

/** The parameters with which an assistant sends its user to sign in. */
export const authorizeParameters = {
  client_id: clientId,
  code_challenge: pkce.challenge,
  code_challenge_method: "S256",
  redirect_uri: redirectUri,
  response_type: "code",
  scope: "mcp offline_access",
};

/** Asks for tokens in the way of an assistant, which has no browser. */
export const requestTokens = (
  assistant: HttpClient.HttpClient,
  parameters: Readonly<Record<string, string>>
) =>
  HttpClientRequest.post("/louver/auth/oauth2/token").pipe(
    HttpClientRequest.bodyUrlParams({ client_id: clientId, ...parameters }),
    assistant.execute
  );

const noToken = Redacted.make("");

/** The assistant asks for new tokens with its refresh token. */
export const refreshWith = (
  assistant: HttpClient.HttpClient,
  { refresh_token: token = noToken }: typeof Tokens.Type
) =>
  requestTokens(assistant, {
    grant_type: "refresh_token",
    refresh_token: Redacted.value(token),
  });

export interface Consent {
  readonly limits?: AccessLimits;
  readonly scope?: string;
}

/** The user agrees on the consent page at `address`. Returns the address that brings the user back to the assistant. */
export const agree = Effect.fnUntraced(function* (
  browser: HttpClient.HttpClient,
  address: string,
  { limits = noLimits, scope = authorizeParameters.scope }: Consent = {}
) {
  const [, query = ""] = Str.split(address, "?");

  const { url } = yield* HttpClientRequest.post(
    "/louver/auth/oauth2/consent"
  ).pipe(
    HttpClientRequest.bodyJsonUnsafe({
      limits,
      scope,
      accept: true,
      oauth_query: query,
    }),
    browser.execute,
    Effect.flatMap(HttpClientResponse.schemaBodyJson(Redirect))
  );

  return url;
});

/** The assistant sends the code in `address`. */
export const exchange = (assistant: HttpClient.HttpClient, address: string) =>
  requestTokens(assistant, {
    code: new URL(address).searchParams.get("code") ?? "",
    code_verifier: pkce.verifier,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
  });

/** The assistant exchanges the code in `address` for its tokens. */
export const receiveTokens = (
  assistant: HttpClient.HttpClient,
  address: string
) =>
  Effect.flatMap(
    exchange(assistant, address),
    HttpClientResponse.schemaBodyJson(Tokens)
  );

/** Opens the address where an assistant sends its user, and returns the address of the next page. */
export const authorize = (
  browser: HttpClient.HttpClient,
  assistantId: string = clientId
) =>
  browser
    .get("/louver/auth/oauth2/authorize", {
      acceptJson: true,
      urlParams: { ...authorizeParameters, client_id: assistantId },
    })
    .pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Redirect)),
      Effect.map(({ url }) => url)
    );

/** A user who is signed in lets the assistant act for them. Returns the address that brings them back to the assistant. */
export const allow = Effect.fnUntraced(function* (
  browser: HttpClient.HttpClient,
  consent?: Consent
) {
  const page = yield* authorize(browser);

  return yield* agree(browser, page, consent);
});

/** Connects an assistant to a user who is signed in. */
export const connect = (
  {
    assistant,
    browser,
  }: Readonly<Record<"assistant" | "browser", HttpClient.HttpClient>>,
  consent?: Consent
) =>
  Effect.flatMap(allow(browser, consent), (address) =>
    receiveTokens(assistant, address)
  );
