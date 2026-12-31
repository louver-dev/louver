import { Mails } from "@louver/auth/mails";
import * as Cloudflare from "@louver/mail/cloudflare";
import * as Smtp from "@louver/mail/smtp";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { Env } from "./env.ts";
import type { Bindings } from "./env.ts";

class MailSettingMissing extends Schema.TaggedError<
  MailSettingMissing,
  { readonly brand: unique symbol }
>()("MailSettingMissing", { setting: Schema.String }) {
  override get message() {
    return `To send mails, set ${this.setting}. To send none, set neither MAIL_FROM nor SMTP_URL.`;
  }
}

const mailerWith = (
  { EMAIL: binding, MAIL_NETWORK: network }: Bindings,
  from: string,
  server: Env["Service"]["SMTP_URL"]
) => {
  if (Option.isSome(server) && network !== undefined) {
    return Effect.succeed(
      Smtp.layer({
        from,
        url: server.value,
        connect: (address, options) => network.connect(address, options),
      })
    );
  }

  return binding === undefined
    ? Effect.fail(new MailSettingMissing({ setting: "SMTP_URL" }))
    : Effect.succeed(Cloudflare.layer({ binding, from }));
};

const mailerFor = Effect.fnUntraced(function* (bindings: Bindings) {
  const { MAIL_FROM: from, SMTP_URL: server } = yield* Env;

  if (Option.isSome(from)) {
    return yield* mailerWith(bindings, from.value, server).pipe(Effect.asSome);
  }

  return Option.isSome(server)
    ? yield* new MailSettingMissing({ setting: "MAIL_FROM" })
    : Option.none();
});

/** Sends mails over the mail server of the settings, or over the `EMAIL` binding on Cloudflare. The alarm of the Durable Object wakes it. */
export const mailsLayer = (
  storage: Pick<DurableObjectStorage, "setAlarm">,
  bindings: Bindings
) => {
  const wakeAt = (time: Date) => Effect.promise(() => storage.setAlarm(time));

  return Effect.gen(function* () {
    const { APP_URL: baseUrl } = yield* Env;
    const mailer = yield* Effect.orDie(mailerFor(bindings));

    return Option.match(mailer, {
      onNone: () => Mails.off,
      onSome: (sending) =>
        Mails.layer({ baseUrl, wakeAt }).pipe(Layer.provide(sending)),
    });
  }).pipe(Layer.unwrap);
};
