import * as Base64 from "effect/encoding/Base64";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { NewNameSchema } from "#contracts/text/new-text.ts";

/** The largest logo, in pixels and in bytes. */
export const logoLimits = { bytes: 100_000, height: 160, width: 480 };

const pngStart = "\u0089PNG\r\n\u001A\n\0\0\0\rIHDR";
const widthAt = 16;
const heightAt = 20;
const sizeEnd = 24;
const longestLogo = Base64.encode(new Uint8Array(logoLimits.bytes)).length;

const sizeIn = (bytes: Uint8Array) => {
  const start = String.fromCodePoint(...bytes.subarray(0, sizeEnd));

  if (!Str.startsWith(pngStart)(start) || bytes.length < sizeEnd) {
    return Option.none();
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset);

  return Option.some({
    height: view.getUint32(heightAt),
    width: view.getUint32(widthAt),
  });
};

const fits = (logo: string) =>
  logo.length <= longestLogo &&
  Base64.decode(logo).pipe(
    Result.getSuccess,
    Option.filter(({ length }) => length <= logoLimits.bytes),
    Option.flatMap(sizeIn),
    Option.exists(
      ({ height, width }) =>
        height > 0 &&
        height <= logoLimits.height &&
        width > 0 &&
        width <= logoLimits.width
    )
  );

/** A PNG in Base64 that is not larger than `logoLimits`. */
export const LogoSchema = Schema.String.check(
  Schema.makeFilter(
    (logo) => fits(logo) || "The logo is not a PNG, or it is too large."
  )
).pipe(Schema.brand("Logo"));

/** The width and the height of a logo in pixels. */
export const logoSize = (logo: typeof LogoSchema.Type) =>
  Base64.decode(logo).pipe(
    Result.getSuccess,
    Option.flatMap(sizeIn),
    Option.getOrElse(() => ({ height: 0, width: 0 }))
  );

const LogosSchema = Schema.Struct({
  dark: Schema.optional(LogoSchema),
  light: LogoSchema,
});

/** How an installation shows itself in its mails. The name also stands in the head of each mail, so it has no line breaks and no other control characters. The `light` logo shows on every screen, unless there is another one for `dark` screens. */
export const MailBrandSchema = Schema.Struct({
  logos: Schema.optional(LogosSchema),
  name: NewNameSchema.check(Schema.isPattern(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u)),
});

export type MailBrand = typeof MailBrandSchema.Type;

/** What the mails show until an owner changes it. */
export const defaultMailBrand = MailBrandSchema.make({
  name: NewNameSchema.make("Louver"),
});
