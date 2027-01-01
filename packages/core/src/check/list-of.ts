import type { Problem } from "./check.ts";

const mostShown = 5;

/** The first problems as the lines of an error message. */
export const listOf = (problems: readonly Problem[]) => {
  const lines = problems
    .slice(0, mostShown)
    .map(
      ({ at, problem }) => `  ${at === "" ? "The whole object" : at} ${problem}`
    );

  const more = problems.length - lines.length;

  return [...lines, ...(more > 0 ? [`  and ${more} more`] : [])].join("\n");
};
