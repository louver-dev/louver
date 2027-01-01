import type { SavedFlags } from "@louver/core/saved";
import { nothingSaved } from "@louver/core/saved";
import { isSaved } from "@louver/core/saved/is-saved";
import { expect } from "vite-plus/test";

import { flagWith } from "./rulesets.ts";

/** What is wrong with data that an app returned. */
export const problemsOf = (value: {
  readonly flags: object;
  readonly format: number;
  readonly sdkKeys: object;
  readonly segments: object;
  readonly version: number;
}) => {
  const problems: string[] = [];

  const isFine = isSaved(value, ({ at, problem }) => {
    problems.push(`${at} ${problem}`);
  });

  expect(isFine).toBe(problems.length === 0);

  return problems;
};

/** Saved flags with the flag `checkout`, where these parts are different. */
export const withFlag = (flag: Partial<SavedFlags["flags"][string]>) => ({
  ...nothingSaved,
  flags: {
    checkout: {
      ...flagWith({}),
      description: "",
      maintainer: "",
      name: "Checkout",
      tags: [],
      ...flag,
    },
  },
});
