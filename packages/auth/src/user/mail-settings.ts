import type { MailBrand } from "@louver/contracts/mail/brand";
import { changeBrand } from "@louver/contracts/mail/brand-changes";
import type { BrandChanges } from "@louver/contracts/mail/brand-changes";
import { MailNotSent } from "@louver/contracts/mail/not-sent";
import type { Forbidden } from "@louver/contracts/project/access";
import type { LanguageSchema } from "@louver/contracts/user/language";
import type { UserSchema } from "@louver/contracts/user/user";
import { requireOwner } from "@louver/server/access";
import { Audit, events } from "@louver/server/audit";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";
import { mailBrands } from "#auth/mails/mail-brand.ts";
import { Mails } from "#auth/mails/mails.ts";

import { UserWrites } from "./writes.ts";

/** What an owner sees and changes about the mails. Everything here needs an owner. */
export class MailSettings extends Context.Service<
  MailSettings,
  {
    readonly load: Effect.Effect<
      { readonly brand: MailBrand; readonly isOn: boolean },
      Forbidden
    >;
    /** Changes the name or a logo, and leaves the rest as it is. Mails that wait already get the new ones. */
    readonly saveBrand: (
      changes: BrandChanges
    ) => Effect.Effect<void, Forbidden>;
    /** Sends a test to `user`, and waits until the mail server took it. */
    readonly sendTest: (
      user: typeof UserSchema.Type,
      language: typeof LanguageSchema.Type
    ) => Effect.Effect<void, Forbidden | MailNotSent>;
  }
>()("@louver/auth/user/mail-settings/MailSettings") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const audit = yield* Audit;
      const brands = yield* mailBrands;
      const mails = yield* Mails;
      const { write } = yield* UserWrites;

      return {
        load: requireOwner.pipe(
          Effect.andThen(brands.load),
          Effect.map((brand) => ({ isOn: mails.isOn, brand })),
          Effect.withSpan("MailSettings.load")
        ),

        saveBrand: Effect.fn("MailSettings.saveBrand")((changes) =>
          write(
            brands.load.pipe(
              Effect.flatMap((brand) =>
                brands.save(changeBrand(brand, changes))
              ),
              Effect.andThen(audit.record(events["mailBrand.saved"].make({})))
            )
          )
        ),

        sendTest: Effect.fn("MailSettings.sendTest")((user, language) =>
          requireOwner.pipe(
            Effect.andThen(
              mails.sendTest({
                ...Struct.pick(user, ["email", "name"]),
                language,
              })
            ),
            Effect.catchTag("MailFailed", ({ answer = "", reason }) =>
              Effect.fail(
                new MailNotSent({ reason: Str.trim(`${reason} ${answer}`) })
              )
            )
          )
        ),
      };
    })
  ).pipe(Layer.provide(UserWrites.layer), Layer.provide(AuthTables.layer));
}
