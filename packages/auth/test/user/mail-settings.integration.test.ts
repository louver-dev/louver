import { assert } from "@effect/vitest";
import { Mails } from "@louver/auth/mails";
import { LogoSchema, defaultMailBrand } from "@louver/contracts/mail/brand";
import { BrandChangesSchema } from "@louver/contracts/mail/brand-changes";
import { MailNotSent } from "@louver/contracts/mail/not-sent";
import { NewNameSchema } from "@louver/contracts/new-text";
import { logoOf } from "@louver/contracts/test-logo";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { MailFailed } from "@louver/mail/mail-failed";
import { onSqlite } from "@louver/server/test-databases";
import { isDefect, outcomeOf } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Record from "effect/Record";

import { withoutTable } from "#test/setup/endings.ts";
import { Owner, invite, join } from "#test/setup/installation.ts";
import { InstallationWithMails } from "#test/setup/mails/installation-with-mails.ts";
import { MailServer } from "#test/setup/mails/mail-server.ts";

const logos = {
  dark: LogoSchema.make(logoOf(200, 100)),
  light: LogoSchema.make(logoOf(300, 100)),
};

const name = NewNameSchema.make("Acme & Söhne");
const newName = BrandChangesSchema.make({ logos: {}, name });

const newLogos = BrandChangesSchema.make({
  logos: Record.map(logos, Option.some),
});

const noLogos = BrandChangesSchema.make({
  logos: { dark: Option.none(), light: Option.none() },
});

const otherName = NewNameSchema.make("Another name");

const newOtherName = BrandChangesSchema.make({ logos: {}, name: otherName });

const lostName = BrandChangesSchema.make({
  logos: {},
  name: NewNameSchema.make("A lost name"),
});

const nextMail = Effect.gen(function* () {
  const { sendDue } = yield* Mails;
  const { answer, received } = yield* MailServer;

  yield* answer(Effect.void);

  yield* sendDue;

  return yield* Queue.take(received);
});

onSqlite(InstallationWithMails, (it) => {
  it.effect(
    "the mails have the name and the logos, saved one after the other",
    () =>
      Effect.gen(function* () {
        const { rpc } = yield* Owner;

        const before = yield* rpc("mails.settings", undefined);

        yield* invite();

        yield* rpc("mails.saveBrand", newLogos);

        yield* rpc("mails.saveBrand", newName);

        const withLogos = yield* nextMail;

        yield* rpc("mails.saveBrand", noLogos);

        const after = yield* rpc("mails.settings", undefined);

        yield* invite();

        const withoutLogos = yield* nextMail;

        assert.deepStrictEqual(before, { brand: defaultMailBrand, isOn: true });

        assert.deepStrictEqual(after.brand, { name });

        assert.deepStrictEqual(
          Arr.map(withLogos.pictures ?? [], ({ png }) => png),
          [logos.light, logos.dark]
        );

        assert.strictEqual(withLogos.sender, name);

        assert.strictEqual(
          withLogos.subject,
          "Your invitation to Acme & Söhne"
        );

        assert.deepStrictEqual(withoutLogos.pictures, []);
      })
  );
});

onSqlite(InstallationWithMails.pipe(Layer.provideMerge(Overtaking)), (it) => {
  it.effect("a dark logo without a light one is not kept", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const dark = Option.some(logos.dark);
      const light = Option.some(logos.light);

      yield* rpc("mails.saveBrand", noLogos);

      yield* rpc("mails.saveBrand", { logos: { dark } });

      yield* rpc("mails.saveBrand", { logos: { light } });

      const { brand } = yield* rpc("mails.settings", undefined);

      assert.strictEqual(brand.logos?.light, logos.light);

      assert.isUndefined(brand.logos?.dark);
    })
  );

  it.effect("a name that is not in the audit log is not saved", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const before = yield* rpc("mails.settings", undefined);

      const hasFailed = yield* rpc("mails.saveBrand", lostName).pipe(
        isDefect,
        withoutTable("louver_audit_log")
      );

      const after = yield* rpc("mails.settings", undefined);

      assert.isTrue(hasFailed);

      assert.deepStrictEqual(after, before);
    })
  );

  it.effect("a name and logos at the same time are both saved", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;

      yield* rpc("mails.saveBrand", noLogos);

      const outcomes = yield* overtake({
        before: "transaction",
        first: outcomeOf(rpc("mails.saveBrand", newOtherName)),
        second: outcomeOf(rpc("mails.saveBrand", newLogos)),
      });

      const { brand } = yield* rpc("mails.settings", undefined);

      assert.deepStrictEqual(outcomes, ["Success", "Success"]);

      assert.deepStrictEqual(brand, { logos, name: otherName });
    })
  );

  it.effect("only an owner sees, changes and tests the mails", () =>
    Effect.gen(function* () {
      const { rpc: askOwner, user: owner } = yield* Owner;
      const { rpc } = yield* join();

      const outcomes = [
        yield* outcomeOf(rpc("mails.settings", undefined)),
        yield* outcomeOf(rpc("mails.saveBrand", newName)),
        yield* outcomeOf(rpc("mails.sendTest", { language: "en" })),
      ];

      yield* askOwner("mails.saveBrand", newName);

      const [entry] = yield* askOwner("auditLog.ofInstallation", {
        subjects: ["mail"],
      });

      assert.deepStrictEqual(outcomes, ["Forbidden", "Forbidden", "Forbidden"]);

      assert.strictEqual(entry?.actorId, owner.id);
    })
  );

  it.effect("a test goes to its owner at once, or says why not", () =>
    Effect.gen(function* () {
      const { rpc, user } = yield* Owner;
      const { answer, received } = yield* MailServer;

      const send = rpc("mails.sendTest", { language: "de" });

      yield* answer(Effect.void);

      yield* send;

      const { sender, subject, to } = yield* Queue.take(received);

      yield* answer(
        new MailFailed({
          answer: "450 Greylisted",
          isFinal: false,
          reason: "Too busy.",
        })
      );

      const refusal = yield* Effect.flip(send);

      assert.strictEqual(to, user.email);

      assert.strictEqual(subject, `Testmail von ${sender}`);

      assert.deepStrictEqual(
        refusal,
        new MailNotSent({ reason: "Too busy. 450 Greylisted" })
      );
    })
  );
});
