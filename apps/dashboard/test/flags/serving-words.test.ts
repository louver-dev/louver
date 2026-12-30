import { describe, expect, it } from "@effect/vitest";
import { servingIn } from "@louver/contracts/flag/serving";
import { flagOf, serves } from "@louver/contracts/test-overview";

import { servingWords } from "#dashboard/flags/serving-words.ts";
import { production } from "#test/setup/kiosk.ts";
import { english, german } from "#test/setup/translators.ts";

const flag = flagOf(1, {
  environments: [
    serves({
      fallthrough: {
        kind: "organization",
        split: [{ variant: "on", weight: 100_000 }],
        type: "rollout",
      },
    }),
  ],
});

describe(servingWords, () => {
  it.each([
    { i18n: english, name: "On", note: "by organization", state: "Partly on" },
    {
      i18n: german,
      name: "An",
      note: "nach organization",
      state: "Teilweise an",
    },
  ])(
    "says $state for a flag that is on for all organizations",
    ({ i18n, name, note, state }) => {
      expect(
        servingWords(i18n, flag, servingIn(flag, production.id))
      ).toMatchObject({ notes: [note], shares: [{ name }], state });
    }
  );
});
