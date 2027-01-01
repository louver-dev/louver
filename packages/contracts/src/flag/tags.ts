import { maxTagLength, maxTags } from "@louver/core/saved/limits";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";

import { findRepeats } from "#contracts/internal/repeats.ts";
import { isStorable } from "#contracts/text/text.ts";

const hasUniqueTags = Schema.makeFilter<readonly string[]>((tags) =>
  findRepeats(
    Arr.map(tags, (tag, index) => ({
      id: tag,
      issue: `tag "${tag}" already exists`,
      path: [index],
    }))
  )
);

/** Words that group flags, such as "checkout". A flag has at most 20 different tags. A tag has 1 to 50 characters and no space at the start or the end. */
export const TagsSchema = Schema.Array(
  Schema.NonEmptyString.check(
    Schema.isTrimmed(),
    Schema.isMaxLength(maxTagLength),
    isStorable
  )
).check(Schema.isMaxLength(maxTags), hasUniqueTags);
