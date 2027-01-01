import type { LogoSchema, MailBrand } from "@louver/contracts/mail/brand";
import { snakeCase, text } from "drizzle-orm/sqlite-core";

/** The name and the logos in the mails. The table is empty until an owner changes them, and then it has one row. */
export const mailBrand = snakeCase.table("louver_mail_brand", {
  id: text().primaryKey(),
  name: text().$type<MailBrand["name"]>().notNull(),
  lightLogo: text().$type<typeof LogoSchema.Type>(),
  darkLogo: text().$type<typeof LogoSchema.Type>(),
});
