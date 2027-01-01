import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { LogoSchema, MailBrandSchema } from "./brand.ts";
import type { MailBrand } from "./brand.ts";

const LogoChangeSchema = LogoSchema.pipe(
  Schema.OptionFromNullOr,
  Schema.optionalKey
);

/** What an owner changes about the brand. What is missing stays as it is, so two owners can change different parts at the same time. A logo that is `None` goes away. */
export const BrandChangesSchema = Schema.Struct({
  logos: Schema.Struct({ dark: LogoChangeSchema, light: LogoChangeSchema }),
  name: Schema.optionalKey(MailBrandSchema.fields.name),
});

export type BrandChanges = typeof BrandChangesSchema.Type;

/** The brand after the changes. Without a light logo there is no dark one. */
export const changeBrand = (
  brand: MailBrand,
  { logos, name = brand.name }: BrandChanges
) => {
  const logoFor = (theme: keyof typeof logos) => {
    const change = logos[theme];

    return change === undefined
      ? brand.logos?.[theme]
      : Option.getOrUndefined(change);
  };

  const light = logoFor("light");

  const changed: MailBrand =
    light === undefined
      ? { name }
      : { logos: { dark: logoFor("dark"), light }, name };

  return changed;
};
