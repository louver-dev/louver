import { inside } from "#core/check/check.ts";
import { hasKeyForm } from "#core/check/plain.ts";
import type { FlagDefinition } from "#core/definition/definition.ts";
import { isSame } from "#core/is-same.ts";
import type { Json } from "#core/json.ts";
import { own } from "#core/own.ts";
import type { SavedFlag } from "#core/saved/flags.ts";
import { maxNameLength } from "#core/saved/limits.ts";
import { isBoolean, isNumber, isText } from "#core/scalar.ts";

import { assertJson, takeDefault } from "./assert-json.ts";
import { assertWhole } from "./assert-whole.ts";
import type { Step } from "./step.ts";
import { without } from "./without.ts";

const textOf = (value: Json) => {
  if (isBoolean(value)) {
    return value ? "on" : "off";
  }

  return isText(value) || isNumber(value) ? String(value) : "";
};

const newVariantId = (value: Json, variants: SavedFlag["variants"]) => {
  const isFree = (id: string) => variants.every((variant) => variant.id !== id);
  const text = textOf(value);

  if (hasKeyForm(text) && isFree(text)) {
    return text;
  }

  let number = 1;

  while (!isFree(`value-${number}`)) {
    number += 1;
  }

  return `value-${number}`;
};

/** Finds the variant with this value, or adds one. */
export const withValue = (flag: SavedFlag, value: Json) => {
  const known = flag.variants.find((variant) => isSame(variant.value, value));

  if (known !== undefined) {
    return { flag, id: known.id };
  }

  const id = newVariantId(value, flag.variants);

  return { flag: { ...flag, variants: [...flag.variants, { id, value }] }, id };
};

/** What everyone else gets while some users get `value`: `false` instead of `true`, and the default value of the flag instead of any other value. If the flag does not accept `false`, it is the default value too, unless that is `true`. */
export const otherValue = <Value>(
  flag: FlagDefinition<Value>,
  value: Value
) => {
  const isOnOrOff = flag.default === true || flag.parse(false) === false;

  if (value === true && isOnOrOff) {
    return false;
  }

  const other: Value = flag.default;

  assertJson(other, "default");

  return other;
};

const newFlag = (key: string, defaultValue: Json, salt: string) => {
  const value = defaultValue === true ? false : defaultValue;
  const id = newVariantId(value, []);

  const off = {
    salt,
    clientSide: false,
    description: "",
    fallthrough: { type: "variant", variant: id },
    maintainer: "",
    name: key.slice(0, maxNameLength),
    offVariant: id,
    on: false,
    rules: [],
    tags: [],
    targets: [],
    variants: [{ id, value }],
  } satisfies SavedFlag;

  if (defaultValue !== true) {
    return off;
  }

  const on = withValue(off, true);

  return {
    ...on.flag,
    fallthrough: { type: "variant", variant: on.id },
    on: true,
  } satisfies SavedFlag;
};

/**
 * Changes one flag, and creates it if it does not exist. A new flag gives everyone its default value.
 *
 * @param flag - The flag in the code of the app.
 * @param edit - Returns the changed flag. It gets a copy.
 * @returns Makes the step. Pass it a random text. Only a new flag uses it, to choose the users of a percentage.
 */
export const changeFlag = (
  flag: FlagDefinition<unknown>,
  edit: (flag: SavedFlag) => SavedFlag
) => {
  const taken = { key: flag.key, readDefault: takeDefault(flag) };

  return (salt: string) =>
    ({
      needs: "editor",
      next: (saved) => {
        const before =
          own(saved.flags, taken.key) ??
          newFlag(taken.key, taken.readDefault(), salt);

        const edited = edit(structuredClone(before));

        assertWhole(edited, inside("flags", taken.key));

        return { ...saved, flags: { ...saved.flags, [taken.key]: edited } };
      },
    }) satisfies Step;
};

/** Turns a flag off. Everyone gets its value for "off". The rules stay. Like `changeFlag`, it returns a function that makes the step. */
export const turnOff = (flag: FlagDefinition<unknown>) =>
  changeFlag(flag, (before) => ({ ...before, on: false }));

/** Deletes a flag. The app gets the default value again. */
export const deleteFlag = (
  flag: string | Pick<FlagDefinition<unknown>, "key">
) => {
  const key = isText(flag) ? flag : flag.key;

  return {
    needs: "editor",
    next: (saved) => ({ ...saved, flags: without(saved.flags, key) }),
  } satisfies Step;
};
