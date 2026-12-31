import { isOnAndOff } from "@louver/contracts/flag/variants";
import type { WithVariants } from "@louver/contracts/flag/variants";
import { wholeWeight } from "@louver/contracts/ruleset/serve";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { Translator } from "#dashboard/texts/i18n.ts";

const encodeJson = Schema.encodeOption(
  Schema.fromJsonString(Schema.Json, { space: "  " })
);

/** The value of a variant as JSON, on several lines. */
export const valueText = (value: Schema.Json) =>
  Option.getOrElse(encodeJson(value), () => "");

/** The name of a variant. A flag that only turns something on and off has "On" and "Off". */
export const variantName = (
  i18n: Translator,
  flag: WithVariants,
  id: string
) => {
  const { name = id, value } =
    Arr.findFirst(flag.variants, (variant) => variant.id === id).pipe(
      Option.getOrUndefined
    ) ?? {};

  if (name !== id || !isOnAndOff(flag)) {
    return name;
  }

  return i18n.text(value === true ? "flags.variant.on" : "flags.variant.off");
};

/** The variants of a flag to pick from, each with its name. */
export const variantItems = (i18n: Translator, flag: WithVariants) =>
  Arr.map(flag.variants, ({ id }) => ({
    label: variantName(i18n, flag, id),
    value: id,
  }));

/**
 * What a rule serves, such as `25% On, 75% Off`. `showsKind` also says that the shares are for
 * people, which goes without saying elsewhere.
 */
export const serveWords = (
  i18n: Translator,
  options: {
    readonly flag: WithVariants;
    readonly serve: Serve;
    readonly showsKind?: boolean;
  }
) => {
  const { flag, serve, showsKind = false } = options;

  if (serve.type === "variant") {
    return variantName(i18n, flag, serve.variant);
  }

  const shares = Fn.pipe(
    Arr.filter(serve.split, ({ weight }) => weight > 0),
    Arr.map(
      ({ variant, weight }) =>
        `${i18n.exactPercent(weight / wholeWeight)} ${variantName(i18n, flag, variant)}`
    ),
    Arr.join(", ")
  );

  return serve.kind === "user" && !showsKind
    ? shares
    : i18n.text("rule.byKind", { kind: serve.kind, shares });
};
