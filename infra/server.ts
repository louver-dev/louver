import type { EmailSchema } from "@louver/contracts/user/user";
import { AppRpcs } from "@louver/rpc/app";
import * as Effect from "effect/Effect";
import type * as Cookies from "effect/http/Cookies";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as Schema from "effect/Schema";

const McpEndpoint = Schema.Struct({ resource: Schema.URLFromString });

/** What a user signs in with. */
export interface Credentials {
  readonly email: typeof EmailSchema.Type;
  readonly password: Redacted.Redacted;
}

/** Connects to a running Louver server. `mcpUrl` is the address for assistants. After `signIn`, `call` acts as the user. */
export const connectTo = Effect.fnUntraced(function* (address: URL) {
  const cookies = yield* Ref.make<readonly Cookies.Cookie[]>([]);

  const { resource: mcpUrl } = yield* HttpClient.get(
    new URL("/.well-known/oauth-protected-resource/louver/mcp", address)
  ).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(McpEndpoint))
  );

  const browser = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest(HttpClientRequest.setHeader("origin", mcpUrl.origin)),
    HttpClient.withCookiesRef(cookies)
  );

  const protocol = yield* RpcClient.layerProtocolHttp({
    url: new URL("/louver/rpc", address).href,
  }).pipe(
    Layer.provide([
      RpcSerialization.layerNdjson,
      Layer.succeed(HttpClient.HttpClient, browser),
    ]),
    Layer.build
  );

  const call = yield* RpcClient.make(AppRpcs, { flatten: true }).pipe(
    Effect.provideContext(protocol)
  );

  const signIn = Effect.fnUntraced(function* ({
    email,
    password,
  }: Credentials) {
    const { status } = yield* HttpClientRequest.post(
      new URL("/louver/auth/sign-in/email", address)
    ).pipe(
      HttpClientRequest.bodyJsonUnsafe({
        email,
        password: Redacted.value(password),
      }),
      browser.execute
    );

    return status;
  });

  return { call, mcpUrl, signIn };
});

export type Server = Effect.Success<ReturnType<typeof connectTo>>;
