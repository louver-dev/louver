import { assert, layer as withLayer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import { setUpOwner } from "@louver/worker/test-app";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import {
  GenericContainer,
  Network,
  RandomPortGenerator,
  Wait,
} from "testcontainers";

import { Image, createCertificate, startContainer } from "#test/setup/image.ts";
import { startMailServer } from "#test/setup/mail-server.ts";
import { outputOf, repository } from "#test/setup/repository.ts";
import { setupCodesOf } from "#test/setup/setup-codes.ts";

const mailHost = "mail.internal";
const port = 8080;
const certificatePath = "/certificate.pem";

const colleague = {
  email: EmailSchema.make("ada@example.com"),
  language: "en" as const,
  name: NameSchema.make("Ada"),
  owner: false,
};

const encrypted = {
  MP_SMTP_AUTH: "louver:secret",
  MP_SMTP_TLS_CERT: certificatePath,
  MP_SMTP_TLS_KEY: certificatePath,
};

const startNetwork = Effect.acquireRelease(
  Effect.promise(() => new Network().start()),
  (network) => Effect.promise(() => network.stop())
);

const newCertificate = Effect.gen(function* () {
  const image = yield* Image;

  const container = yield* startContainer(
    new GenericContainer(image)
      .withEntrypoint(["sleep", "infinity"])
      .withWaitStrategy(Wait.forSuccessfulCommand("true"))
  );

  return yield* createCertificate(container, mailHost);
}).pipe(Effect.scoped);

const encodeText = Schema.encodeEffect(Schema.fromJsonString(Schema.String));

const configThatTrusts = Effect.fnUntraced(function* (certificate: string) {
  const files = yield* FileSystem.FileSystem;
  const text = yield* encodeText(certificate);

  const config = yield* files.readFileString(
    `${repository}/infra/docker/workerd.capnp`
  );

  return Str.replaceAll(
    "trustBrowserCas = true",
    `trustBrowserCas = true, trustedCertificates = [${text}]`
  )(config);
});

const inviteWith = Effect.fnUntraced(function* (options: {
  readonly isTrusted: boolean;
  readonly mailServer: Readonly<Record<string, string>>;
  readonly smtpUrl: string;
}) {
  const { isTrusted, mailServer, smtpUrl } = options;
  const image = yield* Image;
  const network = yield* startNetwork;
  const certificate = yield* newCertificate;

  const { lastMail } = yield* startMailServer(mailServer, (container) =>
    container
      .withNetwork(network)
      .withNetworkAliases(mailHost)
      .withCopyContentToContainer([
        { content: certificate, target: certificatePath },
      ])
  );

  const hostPort = yield* Effect.promise(() =>
    new RandomPortGenerator().generatePort()
  );

  const origin = `http://localhost:${hostPort}`;
  const config = yield* configThatTrusts(certificate);

  const louver = yield* startContainer(
    new GenericContainer(image)
      .withNetwork(network)
      .withEnvironment({
        APP_URL: origin,
        MAIL_FROM: "louver@example.com",
        SMTP_URL: smtpUrl,
      })
      .withCopyContentToContainer(
        isTrusted ? [{ content: config, target: "/app/workerd.capnp" }] : []
      )
      .withExposedPorts({ container: port, host: hostPort })
      .withWaitStrategy(Wait.forHealthCheck())
  );

  const { rpc } = yield* setUpOwner({
    href: `${origin}/`,
    setupCodes: yield* setupCodesOf(louver),
    origin,
  });

  yield* rpc("users.create", colleague);

  const log = outputOf("docker", ["logs", louver.getId()]);

  return { lastMail, log, origin };
});

withLayer(Image.layer, {
  excludeTestServices: true,
  timeout: "10 minutes",
})((it) => {
  it.effect.each([
    {
      mailServer: { ...encrypted, MP_SMTP_REQUIRE_STARTTLS: "true" },
      smtpUrl: `smtp://louver:secret@${mailHost}:1025`,
    },
    {
      mailServer: { ...encrypted, MP_SMTP_REQUIRE_TLS: "true" },
      smtpUrl: `smtps://louver:secret@${mailHost}:1025`,
    },
  ])(
    "reaches a mail server in its private network at $smtpUrl",
    ({ mailServer, smtpUrl }) =>
      Effect.gen(function* () {
        const { lastMail, origin } = yield* inviteWith({
          isTrusted: true,
          mailServer,
          smtpUrl,
        });

        const { Text } = yield* lastMail;

        assert.include(Text, `${origin}/set-password#`);
      }),
    60_000
  );

  it.effect(
    "gives no mail to a server with a certificate that nobody trusts",
    () =>
      Effect.gen(function* () {
        const { log } = yield* inviteWith({
          isTrusted: false,
          mailServer: encrypted,
          smtpUrl: `smtp://louver:secret@${mailHost}:1025`,
        });

        const lines = yield* log.pipe(
          Effect.repeat({ until: Str.includes("could not send") })
        );

        assert.include(lines, "its certificate is valid for the host");
      }),
    60_000
  );
});
