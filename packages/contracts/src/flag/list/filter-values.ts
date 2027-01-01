import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";

import { isStorable } from "#contracts/text/text.ts";

const mostValues = 100;
const longestValue = 255;

/** The values of one filter of the flag list. The server takes at most 100, and each one has at most 255 characters. */
export const FilterValuesSchema = Schema.Array(
  Schema.String.check(isStorable, Schema.isMaxLength(longestValue))
).check(Schema.isMaxLength(mostValues));

/** The values of a filter that the server takes, from all that an address has. */
export const filterValuesOf = <Value extends string>(
  values: readonly Value[]
) =>
  Fn.pipe(
    values,
    Arr.filter(({ length }) => length <= longestValue),
    Arr.dedupe,
    Arr.take(mostValues)
  );
