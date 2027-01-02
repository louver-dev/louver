import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import type { GenericContainer } from "testcontainers";
import { Wait } from "testcontainers";

import { containerFrom, startContainer } from "./image.ts";

const mailpit = "axllent/mailpit:v1.34.1";
const smtpPort = 1025;
const webPort = 8025;

const Mail = Schema.Struct({
  From: Schema.Struct({ Address: Schema.String, Name: Schema.String }),
  HTML: Schema.String,
  Inline: Schema.Array(
    Schema.Struct({
      ContentID: Schema.String,
      ContentType: Schema.String,
      Size: Schema.Int,
    })
  ),
  Subject: Schema.String,
  Text: Schema.String,
  To: Schema.Array(Schema.Struct({ Address: Schema.String })),
});

/** Starts a mail server that keeps all mails. The settings of Mailpit change how it answers. A process on this computer reaches it at `address`. `lastMail` waits for a mail and returns the newest. */
export const startMailServer = Effect.fnUntraced(function* (
  settings: Readonly<Record<string, string>>,
  prepare: (container: GenericContainer) => GenericContainer = (container) =>
    container
) {
  const mailServer = yield* containerFrom(mailpit);

  const container = yield* startContainer(
    prepare(mailServer)
      .withEnvironment(settings)
      .withExposedPorts(smtpPort, webPort)
      .withWaitStrategy(Wait.forHttp("/readyz", webPort))
  );

  const host = container.getHost();

  const lastMail = HttpClient.get(
    `http://${host}:${container.getMappedPort(webPort)}/api/v1/message/latest`
  ).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(Mail)),
    Effect.retry(Schedule.spaced("100 millis"))
  );

  return {
    address: `${host}:${container.getMappedPort(smtpPort)}`,
    lastMail,
  };
});
