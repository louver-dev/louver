import { AuthRoutes } from "@louver/auth/auth";
import { Mails } from "@louver/auth/mails";
import { AuthenticatedLayer, UserHandlers } from "@louver/auth/rpc";
import { Users } from "@louver/auth/users";
import { NameSchema } from "@louver/contracts/text";
import type { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import type { UserId } from "@louver/contracts/user/user";
import { EmailSchema } from "@louver/contracts/user/user";
import { ManagementRpcs } from "@louver/rpc/management";
import { SetupRpcs, UserRpcs } from "@louver/rpc/users";
import { ManagementHandlers } from "@louver/server/rpc";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import type * as Cookies from "effect/http/Cookies";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";
import type * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { baseUrl, clientIpHeader, servicesWith } from "./services.ts";

export const Rpcs = SetupRpcs.merge(UserRpcs, ManagementRpcs);

export const Routes = Layer.merge(
  AuthRoutes,
  RpcServer.layerHttp({ group: Rpcs, path: "/rpc", protocol: "http" })
).pipe(
  Layer.provide([ManagementHandlers, UserHandlers, AuthenticatedLayer]),
  Layer.provide(RpcSerialization.layerNdjson)
);

/** Adds the services of an installation without mails to an HTTP client that calls `Routes`. */
export const installationWith = <A, E, R>(client: Layer.Layer<A, E, R>) =>
  client.pipe(Layer.provideMerge(servicesWith(Mails.off)));

const newAddress = Effect.sync(() => {
  const id = SecureRandom.uuidV7Unsafe();

  return `2001:db8:${Str.slice(id, -8, -4)}:${Str.slice(id, -4)}::1`;
});

export const openBrowser = Effect.fnUntraced(function* (
  headers: Readonly<Record<string, string>> = {}
) {
  const cookies = yield* Ref.make<readonly Cookies.Cookie[]>([]);
  const address = yield* newAddress;

  const client = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest(
      HttpClientRequest.setHeaders({
        [clientIpHeader]: address,
        origin: baseUrl,
        ...headers,
      })
    ),
    HttpClient.withCookiesRef(cookies)
  );

  const rpcHttpClient = client.pipe(
    HttpClient.mapRequestInput(HttpClientRequest.setUrl("/rpc")),
    Layer.succeed(HttpClient.HttpClient)
  );

  const rpc = yield* RpcClient.make(Rpcs, { flatten: true }).pipe(
    Effect.provide(
      RpcClient.layerProtocolHttp({ url: "" }).pipe(
        Layer.provide([RpcSerialization.layerNdjson, rpcHttpClient])
      )
    )
  );

  const post = (path: string, body: Schema.Json) =>
    HttpClientRequest.post(`/louver/auth${path}`).pipe(
      HttpClientRequest.bodyJsonUnsafe(body),
      client.execute,
      Effect.map(({ status }) => status)
    );

  return {
    client,
    post,
    rpc,
    createLink: (userId: UserId) =>
      rpc("users.createPasswordLink", { language: "en", userId }).pipe(
        Effect.map(({ link }) => link)
      ),
    askForLink: (email: string) => post("/request-password-link", { email }),
    get: (path: string) =>
      client
        .get(`/louver/auth${path}`)
        .pipe(Effect.map(({ status }) => status)),
    changePassword: (current: Redacted.Redacted = password) =>
      post("/change-password", {
        currentPassword: Redacted.value(current),
        newPassword: Redacted.value(nextPassword),
      }),
    setPassword: (
      { token }: Pick<typeof PasswordLinkSchema.Type, "token">,
      newPassword: Redacted.Redacted = password
    ) =>
      post("/reset-password", {
        newPassword: Redacted.value(newPassword),
        token: Redacted.value(token),
      }),
    signIn: (email: string, attempt: Redacted.Redacted = password) =>
      post("/sign-in/email", { email, password: Redacted.value(attempt) }),
  };
});

export const password = Redacted.make("correct horse battery");
const nextPassword = Redacted.make("another good password");

export const newUser = Effect.sync(() => {
  const id = SecureRandom.uuidV7Unsafe();

  return {
    email: EmailSchema.make(`${id}@example.com`),
    name: NameSchema.make(`Name of ${id}`),
  };
});

export class Owner extends Context.Service<Owner>()(
  "@louver/auth/test/setup/installation/Owner",
  {
    make: Effect.gen(function* () {
      const users = yield* Users;
      const account = { ...(yield* newUser), password };
      const user = yield* users.setUp(account);
      const browser = yield* openBrowser();

      yield* browser.signIn(user.email);

      return { ...browser, user };
    }),
  }
) {
  static readonly layer = Layer.effect(this, this.make);
}

export const invite = Effect.fnUntraced(function* (
  role: "owner" | "user" = "user"
) {
  const { rpc } = yield* Owner;
  const browser = yield* openBrowser();

  return {
    ...browser,
    ...(yield* rpc("users.create", {
      ...(yield* newUser),
      language: "en",
      owner: role === "owner",
    })),
  };
});

export const join = Effect.fnUntraced(function* (
  role?: Parameters<typeof invite>[0]
) {
  const invited = yield* invite(role);

  yield* invited.setPassword(invited.link);

  yield* invited.signIn(invited.user.email);

  return invited;
});
