import { isObject } from "#core/check/plain.ts";

import { InvalidChangeError } from "./invalid-change-error.ts";

/**
 * Refuses a change because of one place in it.
 *
 * @param at - The place, such as `percent`.
 * @param problem - What is wrong there.
 */
export const failAt = (at: string, problem: string) => {
  throw new InvalidChangeError([{ at, problem }]);
};

/**
 * Refuses options that Louver would ignore, because the change would then do something else than the app wrote.
 *
 * @typeParam Options - The options of the change.
 * @param options - What the app passed.
 * @param names - The names that the options can have, two or more.
 * @returns A copy with every option. Use it instead of the options, because a getter can return something else the next time.
 */
export const checkOptions = <Options extends object>(
  options: Options,
  names: readonly (keyof Options & string)[]
) => {
  const known = new Set<string>(names);
  const allowed = `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

  const copy = { ...options };

  if (
    !isObject(options) ||
    names.some((name) => name in options && !(name in copy))
  ) {
    failAt("options", `is not a plain object. Use an object with ${allowed}`);
  }

  for (const [name, option] of Object.entries(copy)) {
    if (!known.has(name)) {
      failAt("options", `has "${name}". Use ${allowed}`);
    }

    if (option === undefined) {
      failAt(name, "is undefined. Leave it out if you do not need it");
    }
  }

  return copy;
};
