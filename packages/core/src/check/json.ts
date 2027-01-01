import type { Json } from "#core/ruleset/flag.ts";
import { isBoolean, isText } from "#core/scalar.ts";

import type { Check } from "./check.ts";
import { refuse } from "./check.ts";
import { isList, isObject } from "./plain.ts";
import { isScalar } from "./values.ts";

const mostLevels = 32;

const jsonWithin: (levels: number) => Check<Json> =
  (levels) =>
  (value, place): value is Json => {
    if (isText(value)) {
      return isScalar(value, place);
    }

    if (!isList(value) && !isObject(value)) {
      return (
        value === null ||
        isBoolean(value) ||
        Number.isFinite(value) ||
        refuse(
          place,
          "has a part that JSON cannot hold, such as undefined, NaN or a Date"
        )
      );
    }

    if (levels === 0) {
      return refuse(
        place,
        `has more than ${mostLevels} levels of objects and lists`
      );
    }

    const parts = isList(value) ? [...value] : Object.entries(value).flat();

    return parts.every((part) => jsonWithin(levels - 1)(part, place));
  };

/** Reports only the place of the whole value, because a name inside it can be the key of a user. */
export const isJson = jsonWithin(mostLevels);
