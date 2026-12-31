import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { SmtpUrlSchema, smtpServerOf } from "#mail/smtp/smtp-url.ts";

const decode = Fn.flow(
  (address: string) => Redacted.make(address),
  Schema.decodeEffect(SmtpUrlSchema)
);

const TypedText = Schema.NonEmptyString.check(
  Schema.makeFilter((text) => text.isWellFormed())
);

it.effect.each([
  { address: "smtps://mail.example.com", port: 465, security: "tls" },
  { address: "smtp://mail.example.com", port: 587, security: "starttls" },
  { address: "smtp://mail.example.com/", port: 587, security: "starttls" },
  { address: "smtp://mail.example.com?tls=off", port: 587, security: "none" },
  { address: "smtp://mail.example.com:25", port: 25, security: "starttls" },
])("$address uses port $port and $security", ({ address, ...expected }) =>
  Effect.gen(function* () {
    const url = yield* decode(address);
    const { port, security } = smtpServerOf(url);

    assert.deepStrictEqual({ port, security }, expected);
  })
);

it.effect.each([
  {
    address: "smtps://mail.müller.example",
    host: "mail.xn--mller-kva.example",
  },
  { address: "smtps://Mail.example.com:443", host: "mail.example.com" },
  { address: "smtps://[2001:db8::1]", host: "[2001:db8::1]" },
])("connects to $host for $address", ({ address, host }) =>
  Effect.gen(function* () {
    const url = yield* decode(address);

    assert.strictEqual(smtpServerOf(url).host, host);
  })
);

it.effect.prop(
  "every name and password can stand in the address",
  { password: TypedText, user: TypedText },
  ({ password, user }) =>
    Effect.gen(function* () {
      const url = yield* decode(
        `smtps://${encodeURIComponent(user)}:${encodeURIComponent(password)}@mail.example.com`
      );

      const { signIn } = smtpServerOf(url);

      assert.deepStrictEqual(signIn, Option.some({ password, user }));
    })
);

it.effect.each([
  "https://name:my-password@mail.example.com",
  "smtp://name:my-password@mail.example.com?tls=of",
  "smtp://name:my-password@mail.example.com/inbox",
  "smtps://name:my-password%@mail.example.com",
  "smtps://:my-password@mail.example.com",
  "smtps://my-password@mail.example.com",
  "smtps://name:my-password@mail%.example.com",
])("%s is refused, and the error hides the password", (address) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(decode(address));

    assert.isTrue(Exit.isFailure(exit));

    assert.include(String(exit), "an address such as smtps://");

    assert.isFalse(Str.includes("my-password")(String(exit)));
  })
);
