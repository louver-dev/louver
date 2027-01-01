import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer as withLayer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Fn from "effect/Function";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { PublicServer, address, compose } from "#test/setup/public-server.ts";
import { outputOf } from "#test/setup/repository.ts";
import { addFlag } from "#test/setup/watched-flag.ts";

const LineSchema = Schema.StructWithRest(
  Schema.Struct({
    duration: Schema.optionalKey(Schema.Finite),
    level: Schema.String,
    logger: Schema.String,
    reason: Schema.optionalKey(Schema.String),
    ts: Schema.Finite,
  }),
  [Schema.Record(Schema.String, Schema.Unknown)]
);

const decodeLine = Schema.decodeOption(Schema.fromJsonString(LineSchema));

const linesFrom = Effect.fnUntraced(function* (loggers: readonly string[]) {
  const { site } = yield* PublicServer;
  const log = yield* outputOf("docker", ["logs", site.reachable.getId()]);

  return Fn.pipe(
    Str.split(log, "\n"),
    Arr.map((line) => decodeLine(line)),
    Arr.getSomes,
    Arr.filter(({ logger }) => Arr.contains(loggers, logger))
  );
});

const withoutTimeAndReason = (lines: readonly (typeof LineSchema.Type)[]) =>
  Arr.map(lines, (line) => Struct.omit(line, ["duration", "reason", "ts"]));

withLayer(Layer.merge(NodeServices.layer, PublicServer.layer(compose)), {
  excludeTestServices: true,
  timeout: "10 minutes",
})((it) => {
  it.effect("has only the reason if something fails", () =>
    Effect.gen(function* () {
      const { owner, site } = yield* PublicServer;
      const { environmentId, projectId } = yield* addFlag("kiosk");

      const { secret } = yield* owner.rpc("sdkKeys.create", {
        environmentId,
        projectId,
        kind: "server",
        name: NameSchema.make("Mail service"),
      });

      yield* Effect.promise(() =>
        site.louver.exec([
          "openssl",
          "s_client",
          "-alpn=acme-tls/1",
          "-connect=caddy:443",
          "-servername=ada lovelace.localhost",
        ])
      );

      const connected = yield* Deferred.make();

      const connection = yield* HttpClientRequest.get(
        `${address}/louver/sdk/v1/rulesets?search=ada`
      ).pipe(
        HttpClientRequest.bearerToken(secret),
        HttpClient.execute,
        HttpClientResponse.stream,
        Stream.tap(() => Deferred.succeed(connected, undefined)),
        Stream.runDrain,
        Effect.ensuring(Deferred.succeed(connected, undefined)),
        Effect.exit,
        Effect.forkScoped
      );

      yield* Deferred.await(connected);

      yield* outputOf("docker", ["kill", site.louver.getId()]);

      yield* Fiber.join(connection);

      yield* Effect.promise(() =>
        site.reachable.exec(["wget", "-qO-", "http://127.0.0.1/?search=ada"])
      );

      yield* HttpClient.get(`${address}/projects/kiosk/flags?search=ada`, {
        headers: { referer: `${address}/projects/kiosk/flags?search=ada` },
      });

      yield* HttpClient.del(address);

      const connections = yield* linesFrom(["tls"]);
      const errors = Arr.filter(connections, ({ level }) => level === "error");

      assert.deepStrictEqual(withoutTimeAndReason(errors), [
        {
          error:
            "no active ACME challenge: no information found to solve challenge for ",
          level: "error",
          logger: "tls",
          msg: "tls-alpn challenge",
        },
      ]);

      const lines = yield* linesFrom([
        "http.handlers.reverse_proxy",
        "http.log.access",
        "http.log.access.log0",
        "http.log.error",
      ]);

      const failed = {
        bytes_read: 0,
        level: "error",
        logger: "http.log.access.log0",
        msg: "handled request",
        size: 0,
        status: HttpStatus.fromLiteral("BadGateway"),
      };

      assert.deepStrictEqual(withoutTimeAndReason(lines), [
        {
          error: "reading: unexpected EOF",
          level: "warn",
          logger: "http.handlers.reverse_proxy",
          msg: "aborting with incomplete response",
          upstream: "louver:8080",
        },
        { ...failed, method: "GET" },
        failed,
      ]);

      assert.match(lines[1]?.reason ?? "", /^dial tcp(?!.*->)/u);
    })
  );
});
