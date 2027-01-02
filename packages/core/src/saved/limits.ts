/** The most characters of the name of a flag, a segment or an SDK key. */
export const maxNameLength = 100;

/** The most characters of a description. */
export const maxDescriptionLength = 2000;

/** The most tags of a flag. */
export const maxTags = 20;

/** The most characters of a tag. */
export const maxTagLength = 50;

/** The most variants of a flag. */
export const maxVariants = 50;

/** The most variants that a change can leave. A flag that already has more can keep them, but not get more. */
export const mostVariants = (before: number) => Math.max(maxVariants, before);
