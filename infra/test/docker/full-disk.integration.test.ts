import { assert, layer as withLayer } from "@effect/vitest";
import { logoOf } from "@louver/contracts/test-logo";
import { setUpOwner } from "@louver/worker/test-app";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { GenericContainer, Wait } from "testcontainers";

import { Image, startContainer } from "#test/setup/image.ts";
import { outputOf } from "#test/setup/repository.ts";
import { setupCodesOf } from "#test/setup/setup-codes.ts";

const port = 8080;
const logoBytes = 50_000;

const LineSchema = Schema.fromJsonString(
  Schema.Struct({
    level: Schema.String,
    message: Schema.String,
    status: Schema.Finite,
  })
);

withLayer(Image.layer, {
  excludeTestServices: true,
  timeout: "10 minutes",
})((it) => {
  it.effect(
    "a full disk has a line with the id of the failed request, and Louver works again when there is room",
    () =>
      Effect.gen(function* () {
        const image = yield* Image;

        const container = yield* startContainer(
          new GenericContainer(image)
            .withTmpFs({ "/data": "mode=1777,size=12m" })
            .withExposedPorts(port)
            .withWaitStrategy(Wait.forHealthCheck())
        );

        const origin = `http://localhost:${container.getMappedPort(port)}`;

        const { client, rpc } = yield* setUpOwner({
          href: `${origin}/`,
          origin: "http://localhost:8080",
          setupCodes: yield* setupCodesOf(container),
        });

        const run = (command: string) =>
          Effect.promise(() => container.exec(["sh", "-c", command]));

        yield* run("cat /dev/zero > /data/rest");

        const logo = logoOf(300, 100, logoBytes);

        const { headers } = yield* client.post("/louver/rpc", {
          body: HttpBody.text(
            `{"_tag":"Request","headers":[],"id":"1","payload":{"logos":{"dark":null,"light":"${logo}"},"name":"Acme"},"tag":"mails.saveBrand"}\n`
          ),
        });

        yield* run("rm /data/rest");

        const { owner } = yield* rpc("users.current", undefined);
        const log = yield* outputOf("docker", ["logs", container.getId()]);
        const requestId = headers["x-request-id"] ?? "no id";

        const line = yield* Fn.pipe(
          log,
          Str.split("\n"),
          Arr.findFirst(Str.includes(requestId)),
          Effect.fromOption,
          Effect.flatMap(Schema.decodeEffect(LineSchema))
        );

        assert.strictEqual(line.level, "error");

        assert.strictEqual(
          line.status,
          HttpStatus.fromLiteral("InternalServerError")
        );

        assert.include(line.message, "the disk is full");

        assert.include(log, "database or disk is full: SQLITE_FULL");

        assert.isTrue(owner);
      }),
    60_000
  );
});
