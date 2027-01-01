import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { LogoSchema } from "@louver/contracts/mail/brand";
import { NewNameSchema } from "@louver/contracts/new-text";
import { logoOf } from "@louver/contracts/test-logo";
import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as FileSystem from "effect/FileSystem";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Str from "effect/String";
import { Log } from "miniflare";

import {
  openBrowser,
  owner,
  setUpOwner,
  settings,
  startApp,
} from "#test/setup/app.ts";

const colleague = {
  email: EmailSchema.make("ada@example.com"),
  language: "en" as const,
  name: NameSchema.make("Ada"),
  owner: false,
};

const logo = LogoSchema.make(logoOf(300, 100));

const brand = {
  logos: { light: Option.some(logo) },
  name: NewNameSchema.make("Acme"),
};

const withSender = { ...settings, MAIL_FROM: "louver@example.com" };
const hidden = "not for the log";

const mailServer = (address: string) =>
  Object.assign(new URL(address), { password: hidden, username: "louver" })
    .href;

const sentMail = "send_email binding called";

class MailLog extends Log {
  readonly #mails: Queue.Enqueue<string>;

  constructor(mails: Queue.Enqueue<string>) {
    super();

    this.#mails = mails;
  }

  protected override log(message: string) {
    if (Str.includes(sentMail)(message)) {
      Queue.offerUnsafe(this.#mails, message);
    }
  }
}

const startWithCloudflare = Effect.gen(function* () {
  const mails = yield* Queue.unbounded<string>();

  const app = yield* startApp(withSender, {
    email: { send_email: [{ name: "EMAIL" }] },
    log: new MailLog(mails),
  });

  return { app, mails };
});

it.layer(Layer.merge(NodeHttpClient.layerUndici, NodeServices.layer))(
  (test) => {
    test.effect("Cloudflare sends the invitation of a user", () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const { app, mails } = yield* startWithCloudflare;
        const { rpc } = yield* setUpOwner(app);
        const { isMailed } = yield* rpc("users.create", colleague);
        const sent = yield* Queue.take(mails);
        const [path = ""] = /(?<=Text: )\S+/u.exec(sent) ?? [];
        const text = yield* files.readFileString(path);

        assert.isTrue(isMailed);

        assert.include(sent, `From: "Louver" <${withSender.MAIL_FROM}>`);

        assert.include(sent, `To: ${colleague.email}`);

        assert.include(text, `${settings.APP_URL}/set-password#`);
      })
    );

    test.effect("Cloudflare sends a test with the name and the logo", () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const { app, mails } = yield* startWithCloudflare;
        const { rpc } = yield* setUpOwner(app);

        yield* rpc("mails.saveBrand", brand);

        yield* rpc("mails.sendTest", { language: "en" });

        const sent = yield* Queue.take(mails);

        const [path = ""] =
          /(?<=Attachment \(inline\): logo\.png -> )\S+/u.exec(sent) ?? [];

        const attached = yield* files.readFile(path);

        assert.include(sent, `From: "${brand.name}" <${withSender.MAIL_FROM}>`);

        assert.strictEqual(Base64.encode(attached), logo);
      })
    );

    test.effect("a user who forgot the password gets a mail", () =>
      Effect.gen(function* () {
        const { app, mails } = yield* startWithCloudflare;

        yield* setUpOwner(app);

        const { post } = yield* openBrowser(app.href, app.origin);

        const { status } = yield* post("/louver/auth/request-password-link", {
          email: owner.email,
        });

        const sent = yield* Queue.take(mails);

        assert.strictEqual(status, HttpStatus.fromLiteral("Ok"));

        assert.include(sent, `To: ${owner.email}`);

        assert.include(sent, "Subject: New password for Louver");
      })
    );

    test.effect("an installation without a sender mails nobody", () =>
      Effect.gen(function* () {
        const { rpc } = yield* startApp().pipe(Effect.flatMap(setUpOwner));
        const { isMailed } = yield* rpc("users.create", colleague);

        assert.isFalse(isMailed);
      })
    );

    test.effect.each([
      { changes: { MAIL_FROM: "Louver" }, setting: "MAIL_FROM" },
      { changes: { MAIL_FROM: "louver@example.com" }, setting: "SMTP_URL" },
      {
        changes: { SMTP_URL: mailServer("smtp://mail.example.com") },
        setting: "MAIL_FROM",
      },
      {
        changes: {
          MAIL_FROM: "louver@example.com",
          SMTP_URL: mailServer("mail://mail.example.com"),
        },
        setting: "SMTP_URL",
      },
    ])(
      "names the setting $setting and serves no request with $changes",
      ({ changes, setting }) =>
        Effect.gen(function* () {
          const { href, logs } = yield* startApp({ ...settings, ...changes });
          const { client } = yield* openBrowser(href);
          const { status } = yield* client.get("/health");
          const log = yield* Queue.take(logs);

          assert.strictEqual(
            status,
            HttpStatus.fromLiteral("InternalServerError")
          );

          assert.include(log, setting);

          assert.notInclude(log, hidden);

          assert.notInclude(log, encodeURIComponent(hidden));
        })
    );
  }
);
