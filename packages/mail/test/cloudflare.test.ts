import { assert, it } from "@effect/vitest";
import * as Cloudflare from "@louver/mail/cloudflare";
import { Mailer } from "@louver/mail/mailer";
import * as Effect from "effect/Effect";

const sendTo = (code: string) =>
  Mailer.pipe(
    Effect.flatMap(({ send }) =>
      send({
        html: "",
        sender: "Louver",
        subject: "",
        text: "",
        to: "ada@example.com",
      })
    ),
    Effect.provide(
      Cloudflare.layer({
        binding: {
          send: () => Promise.reject(Object.assign(new Error(code), { code })),
        },
        from: "louver@example.com",
      })
    )
  );

it.effect.each([
  { code: "E_RECIPIENT_SUPPRESSED", expected: true },
  { code: "E_CONTENT_TOO_LARGE", expected: true },
  { code: "E_SENDER_NOT_VERIFIED", expected: false },
  { code: "E_RATE_LIMIT_EXCEEDED", expected: false },
])("$code ends the attempts: $expected", ({ code, expected }) =>
  Effect.gen(function* () {
    const { isFinal, reason } = yield* Effect.flip(sendTo(code));

    assert.strictEqual(isFinal, expected);

    assert.include(reason, code);
  })
);
