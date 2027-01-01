import { MailBrandSchema } from "@louver/contracts/mail/brand";
import { BrandChangesSchema } from "@louver/contracts/mail/brand-changes";
import { MailNotSent } from "@louver/contracts/mail/not-sent";
import { Forbidden } from "@louver/contracts/project/access";
import { LanguageSchema } from "@louver/contracts/user/language";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { Authenticated } from "./authenticated.ts";

/** The calls about the mails of the installation. They need an owner. `mails.settings` says whether Louver sends mails, and which name and logo they have. `mails.saveBrand` changes only what it gets. `mails.sendTest` sends a mail to the signed-in user, and answers when the mail server took it. */
export const MailRpcs = RpcGroup.make(
  Rpc.make("settings", {
    error: Forbidden,
    success: Schema.Struct({ brand: MailBrandSchema, isOn: Schema.Boolean }),
  }),
  Rpc.make("saveBrand", {
    error: Forbidden,
    payload: BrandChangesSchema.fields,
  }),
  Rpc.make("sendTest", {
    error: Schema.Union([Forbidden, MailNotSent]),
    payload: { language: LanguageSchema },
  })
)
  .prefix("mails.")
  .middleware(Authenticated);
