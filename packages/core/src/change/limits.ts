import type { SavedFlag } from "#core/saved/flags.ts";
import {
  maxDescriptionLength,
  maxNameLength,
  maxTagLength,
  maxTags,
} from "#core/saved/limits.ts";

/** The texts of a flag or a segment that people write. Only a flag has tags. */
export type Texts = Pick<SavedFlag, "description" | "name"> &
  Partial<Pick<SavedFlag, "tags">>;

const problemsOfLength = (at: string, text: string, most: number) =>
  text.length > most
    ? [{ at, problem: `has more than ${most} characters` }]
    : [];

const problemsOfTags = (
  at: string,
  tags: readonly string[],
  known: ReadonlySet<string>
) => [
  ...(tags.length > maxTags && tags.length > known.size
    ? [{ at, problem: `has more than ${maxTags} tags` }]
    : []),
  ...tags.flatMap((tag, index) =>
    known.has(tag) ? [] : problemsOfLength(`${at}[${index}]`, tag, maxTagLength)
  ),
];

/**
 * Finds texts that are too long. A text that did not change can stay as long as it is, because a later release can have lower limits.
 *
 * @param at - The place of the flag or the segment.
 * @param after - The texts to check.
 * @param before - The texts that are saved now, if there are some.
 * @returns What is too long.
 */
export const findLongTexts = (
  at: string,
  after: Texts,
  before: Texts | undefined
) => [
  ...(after.name === before?.name
    ? []
    : problemsOfLength(`${at}.name`, after.name, maxNameLength)),
  ...(after.description === before?.description
    ? []
    : problemsOfLength(
        `${at}.description`,
        after.description,
        maxDescriptionLength
      )),
  ...problemsOfTags(`${at}.tags`, after.tags ?? [], new Set(before?.tags)),
];
