import { Auth, AuthRoutes } from "@louver/auth/auth";
import { AuthenticatedLayer, UserHandlers } from "@louver/auth/rpc";
import { Users } from "@louver/auth/users";
import type { PasswordLinkSchema } from "@louver/contracts/credentials";
import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user";
import { ManagementRpcs } from "@louver/rpc/management";
import { SetupRpcs, UserRpcs } from "@louver/rpc/users";
import { Members } from "@louver/server/members";
import { ManagementHandlers } from "@louver/server/rpc";
import type { Schema } from "effect";
import { Context, Effect, Layer, Redacted, Ref } from "effect";
import { uuidV7Unsafe } from "effect/crypto/SecureRandom";
import type { Cookies } from "effect/http";
import { HttpClient, HttpClientRequest } from "effect/http";
import { RpcClient, RpcSerialization, RpcServer } from "effect/rpc";

export const baseUrl = "http://flags.test";
const clientIpHeader = "X-Test-Ip";

export const Rpcs = SetupRpcs.merge(UserRpcs, ManagementRpcs);

const Services = Layer.mergeAll(
  Auth.layer({
    baseUrl,
    clientIpHeader,
    secret: Redacted.make("a secret of 32 characters or more"),
  }),
  Members.layer,
  Users.layer
);

export const Routes = Layer.merge(
  AuthRoutes,
  RpcServer.layerHttp({ group: Rpcs, path: "/rpc", protocol: "http" })
).pipe(
  Layer.provide([ManagementHandlers, UserHandlers, AuthenticatedLayer]),
  Layer.provide(RpcSerialization.layerNdjson)
);

/** Adds the services of an installation to an HTTP client that calls `Routes`. */
export const installationWith = <A, E, R>(client: Layer.Layer<A, E, R>) =>
  client.pipe(Layer.provideMerge(Services));

const newAddress = Effect.sync(() => `2001:db8:${uuidV7Unsafe().slice(-4)}::1`);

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

  const rpc = yield* RpcClient.make(Rpcs, { flatten: true }).pipe(
    Effect.provide(
      RpcClient.layerProtocolHttp({ url: "" }).pipe(
        Layer.provide([
          RpcSerialization.layerNdjson,
          Layer.succeed(
            HttpClient.HttpClient,
            HttpClient.mapRequestInput(client, HttpClientRequest.setUrl("/rpc"))
          ),
        ])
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
    post,
    rpc,
    get: (path: string) =>
      client
        .get(`/louver/auth${path}`)
        .pipe(Effect.map(({ status }) => status)),
    setPassword: (
      { token }: typeof PasswordLinkSchema.Type,
      newPassword: Redacted.Redacted = password
    ) =>
      post("/reset-password", {
        newPassword: Redacted.value(newPassword),
        token: Redacted.value(token),
      }),
    signIn: (email: string, secret: Redacted.Redacted = password) =>
      post("/sign-in/email", { email, password: Redacted.value(secret) }),
  };
});

export const password = Redacted.make("correct horse battery");

export const newUser = Effect.sync(() => {
  const id = uuidV7Unsafe();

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
