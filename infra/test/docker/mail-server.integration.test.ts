import { assert, layer as withLayer } from "@effect/vitest";
import { LogoSchema } from "@louver/contracts/mail/brand";
import { NewNameSchema } from "@louver/contracts/new-text";
import { logoOf } from "@louver/contracts/test-logo";
import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import {
  openBrowser,
  setUpOwner,
  settings,
  startApp,
} from "@louver/worker/test-app";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Str from "effect/String";

import { startMailServer } from "#test/setup/mail-server.ts";
import { Platform } from "#test/setup/repository.ts";

const from = "louver@example.com";
const secret = "s3cret/word";

const colleague = {
  email: EmailSchema.make("ada@example.com"),
  language: "de" as const,
  name: NameSchema.make("Ada"),
  owner: false,
};

const lightBytes = 1000;
const darkBytes = 2000;

const brand = {
  logos: {
    dark: Option.some(LogoSchema.make(logoOf(300, 100, darkBytes))),
    light: Option.some(LogoSchema.make(logoOf(300, 100, lightBytes))),
  },
  name: NewNameSchema.make("Acme"),
};

const network = {
  serviceBindings: {
    MAIL_NETWORK: { network: { allow: ["public", "private"] } },
  },
};

const mailFrom = (address: string, password = secret) => ({
  ...settings,
  MAIL_FROM: from,
  SMTP_URL: `smtp://louver:${encodeURIComponent(password)}@${address}?tls=off`,
});

const lineWith = (lines: Queue.Dequeue<string>, text: string) =>
  Queue.take(lines).pipe(Effect.repeat({ until: Str.includes(text) }));

withLayer(Platform, { excludeTestServices: true })((it) => {
  it.effect(
    "a mail that waits leaves after a restart with the right password",
    () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;

        const { address, lastMail } = yield* startMailServer({
          MP_SMTP_AUTH: `louver:${secret}`,
          MP_SMTP_AUTH_ALLOW_INSECURE: "true",
        });

        const options = {
          ...network,
          resourcePersistencePath: yield* files.makeTempDirectoryScoped(),
        };

        const warning = yield* Effect.gen(function* () {
          const app = yield* startApp(mailFrom(address, "wrong"), options);
          const { rpc } = yield* setUpOwner(app);

          yield* rpc("mails.saveBrand", brand);

          yield* rpc("users.create", colleague);

          return yield* lineWith(app.logs, "could not send");
        }).pipe(Effect.scoped);

        const { href } = yield* startApp(mailFrom(address), options);
        const { client } = yield* openBrowser(href);

        yield* client.get("/health");

        const mail = yield* lastMail;

        assert.include(warning, `The mail server ${address} answered 535`);

        assert.notInclude(warning, colleague.email);

        assert.deepStrictEqual(mail.From, { Address: from, Name: brand.name });

        assert.deepStrictEqual(mail.Inline, [
          {
            ContentID: "logo@louver",
            ContentType: "image/png",
            Size: lightBytes,
          },
          {
            ContentID: "logo-dark@louver",
            ContentType: "image/png",
            Size: darkBytes,
          },
        ]);

        assert.deepStrictEqual(mail.To, [{ Address: colleague.email }]);

        assert.strictEqual(mail.Subject, `Deine Einladung zu ${brand.name}`);

        assert.include(mail.Text, `${settings.APP_URL}/set-password#`);

        assert.include(mail.HTML, `${settings.APP_URL}/set-password#`);
      }),
    60_000
  );

  it.effect(
    "gives up when the mail server refuses the recipient for good",
    () =>
      Effect.gen(function* () {
        const { address } = yield* startMailServer({
          MP_CHAOS_TRIGGERS: "Recipient:550:100",
          MP_SMTP_AUTH_ACCEPT_ANY: "true",
          MP_SMTP_AUTH_ALLOW_INSECURE: "true",
        });

        const app = yield* startApp(mailFrom(address), network);
        const { rpc } = yield* setUpOwner(app);

        yield* rpc("users.create", colleague);

        const line = yield* lineWith(app.logs, "cannot send");

        assert.include(line, `${address} answered 550 to RCPT TO`);
      }),
    60_000
  );
});
