import * as NodeSocketServer from "@effect/platform-node/NodeSocketServer";
import { assert, layer as withLayer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { openBrowser, setUpOwner, signIn } from "@louver/worker/test-app";
import { openAssistant } from "@louver/worker/test-assistant";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import { GenericContainer, RandomPortGenerator, Wait } from "testcontainers";

import { Image, startContainer } from "#test/setup/image.ts";
import { outputOf } from "#test/setup/repository.ts";
import { setupCodesOf } from "#test/setup/setup-codes.ts";

const ok = HttpStatus.fromLiteral("Ok");
const port = 8080;

const authSecret = Str.repeat("a", 32);

const host = "0.0.0.0";
const Address = Schema.Struct({ port: Schema.Finite });
const privateHost = "assistant.example.com";

const ComposeConfig = Schema.fromJsonString(
  Schema.Struct({
    services: Schema.Record(
      Schema.String,
      Schema.Struct({
        logging: Schema.Struct({
          driver: Schema.String,
          options: Schema.Record(Schema.String, Schema.String),
        }),
      })
    ),
  })
);

const start = Effect.fnUntraced(function* (
  environment: Readonly<Record<string, string>> = {}
) {
  const hostPort = yield* Effect.promise(() =>
    new RandomPortGenerator().generatePort()
  );

  const url = `http://localhost:${hostPort}`;
  const image = yield* Image;

  const container = yield* startContainer(
    new GenericContainer(image)
      .withEnvironment({ APP_URL: url, ...environment })
      .withExtraHosts([{ host: privateHost, ipAddress: "host-gateway" }])
      .withExposedPorts({ container: port, host: hostPort })
      .withWaitStrategy(Wait.forHealthCheck())
  );

  return { container, url };
});

withLayer(Image.layer, {
  excludeTestServices: true,
  timeout: "10 minutes",
})((it) => {
  it.effect(
    "keeps its setup code, its user, the sessions, and the access tokens after a restart",
    () =>
      Effect.gen(function* () {
        const { container, url } = yield* start();
        const href = `${url}/`;

        const restart = Effect.promise(() => container.restart());

        yield* setupCodesOf(container).pipe(Effect.flatMap(Queue.take));

        yield* restart;

        const { rpc } = yield* setUpOwner({
          href,
          origin: url,
          setupCodes: yield* setupCodesOf(container),
        });

        const { secret: token } = yield* rpc("accessTokens.create", {
          expiresAt: Option.none(),
          limits: noLimits,
          name: NameSchema.make("The assistant"),
        });

        yield* restart;

        const user = yield* rpc("users.current", undefined);
        const newBrowser = yield* openBrowser(href, url);
        const { status } = yield* signIn(newBrowser);
        const assistant = yield* openAssistant(url);
        const callStatus = yield* assistant.call(token);

        assert.isTrue(user.owner);

        assert.strictEqual(status, ok);

        assert.strictEqual(callStatus, ok);
      }),
    60_000
  );

  it.effect(
    "only the server can read its data, also in a volume with open files",
    () =>
      Effect.gen(function* () {
        const { container } = yield* start({ AUTH_SECRET: authSecret });

        const files = (user: string, ...conditions: readonly string[]) =>
          Effect.promise(() =>
            container.exec(["find", "/data", ...conditions], { user })
          ).pipe(Effect.map(({ stdout }) => stdout));

        const readable = yield* files("louver", "-type", "f", "-perm", "/077");

        yield* Effect.promise(() =>
          container.exec(["chmod", "--recursive", "a+rX", "/data"])
        );

        yield* Effect.promise(() => container.restart());

        const all = yield* files("louver", "-name", "*.sqlite");
        const forOthers = yield* files("nobody", "-name", "*.sqlite");

        assert.isEmpty(readable);

        assert.isNotEmpty(all);

        assert.isEmpty(forOthers);
      }),
    60_000
  );

  it.effect(
    "starts with a data folder that belongs to another user",
    () =>
      Effect.gen(function* () {
        const image = yield* Image;

        yield* startContainer(
          new GenericContainer(image)
            .withTmpFs({ "/data": "mode=1777" })
            .withWaitStrategy(Wait.forHealthCheck())
        );
      }),
    60_000
  );

  it.effect(
    "an assistant cannot make the server connect to a private address",
    () =>
      Effect.gen(function* () {
        const { container, url } = yield* start();
        const server = yield* NodeSocketServer.make({ host, port: 0 });
        const connections = yield* Queue.unbounded<string>();

        yield* server
          .run(() => Queue.offer(connections, "connected"))
          .pipe(Effect.forkScoped);

        const { port: privatePort } = yield* Schema.decodeUnknownEffect(
          Address
        )(server.address);

        const { status } = yield* HttpClient.get(
          `${url}/louver/auth/oauth2/authorize`,
          {
            acceptJson: true,
            urlParams: {
              client_id: `https://${privateHost}:${privatePort}/client.json`,
              redirect_uri: "http://127.0.0.1/callback",
              response_type: "code",
            },
          }
        );

        yield* Effect.promise(() =>
          container.exec([
            "bash",
            "-c",
            `exec 3<>/dev/tcp/${privateHost}/${privatePort}`,
          ])
        );

        const connected = yield* Queue.takeAll(connections);

        assert.strictEqual(status, HttpStatus.fromLiteral("BadRequest"));

        assert.deepStrictEqual(connected, ["connected"]);
      }),
    60_000
  );

  it.effect(
    "stops by itself while a dashboard is open",
    () =>
      Effect.gen(function* () {
        const { container, url } = yield* start();

        const { live, rpc } = yield* setUpOwner({
          href: `${url}/`,
          origin: url,
          setupCodes: yield* setupCodesOf(container),
        });

        const { id: projectId } = yield* rpc("projects.create", {
          key: EntityKeySchema.make("kiosk"),
          name: NameSchema.make("Kiosk"),
        });

        const events = yield* Stream.toQueue(
          live("live.watch", { parts: [{ part: "project" }], projectId }),
          { capacity: "unbounded" }
        );

        yield* Queue.take(events);

        const id = container.getId();

        yield* outputOf("docker", ["stop", "--timeout=-1", id]).pipe(
          Effect.timeout("10 seconds")
        );

        const state = yield* outputOf("docker", [
          "inspect",
          "--format={{.State.Status}}",
          id,
        ]);

        assert.strictEqual(Str.trim(state), "exited");
      }),
    60_000
  );

  it.effect(
    "stops without valid settings, and names each of them",
    () =>
      Effect.gen(function* () {
        const output = yield* outputOf("docker", [
          "run",
          "--rm",
          "--env=AUTH_SECRET=short",
          "--env=APP_URL=http://flags.example.com",
          "--env=MAX_TOKEN_DAYS=1 year",
          yield* Image,
        ]);

        assert.include(
          output,
          "Invalid env vars: APP_URL, AUTH_SECRET, MAX_TOKEN_DAYS"
        );
      }),
    60_000
  );

  it.effect("the compose file asks for the domain", () =>
    Effect.gen(function* () {
      const output = yield* outputOf("env", [
        "-u",
        "DOMAIN",
        "docker",
        "compose",
        "--file=infra/docker/compose.yaml",
        "config",
      ]);

      assert.include(output, "variable DOMAIN is missing");
    })
  );

  for (const { setting, size } of [
    { setting: "", size: "100m" },
    { setting: "20m", size: "20m" },
  ]) {
    it.effect(`the compose file limits every log to files of ${size}`, () =>
      Effect.gen(function* () {
        const output = yield* outputOf("env", [
          `MAX_LOG_SIZE=${setting}`,
          "DOMAIN=flags.example.com",
          "docker",
          "compose",
          "--file=infra/docker/compose.yaml",
          "config",
          "--format=json",
        ]);

        const { services } = yield* Schema.decodeEffect(ComposeConfig)(output);

        assert.deepStrictEqual(
          Record.map(services, ({ logging }) => logging),
          Record.map(services, () => ({
            driver: "local",
            options: { "max-file": "5", "max-size": size },
          }))
        );
      })
    );
  }
});
