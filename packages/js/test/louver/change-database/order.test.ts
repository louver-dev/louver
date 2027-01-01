import { fc, it } from "@fast-check/vitest";
import { describe, expect } from "vite-plus/test";

import { useFakeTime } from "#test/setup/database.ts";
import { makeChanges } from "#test/setup/slow-database.ts";

const call = fc.oneof(
  fc.record({
    isStored: fc.constant(true),
    pause: fc.nat(40),
    saveTakes: fc.nat(25),
  }),
  fc.record({
    isStored: fc.constant(false),
    pause: fc.nat(40),
    saveTakes: fc.nat(60),
  })
);

const works = { isStored: true, pause: 0, saveTakes: 0 };
const isStuck = { isStored: false, pause: 0, saveTakes: 20 };

const waitTogether = [isStuck, works, works, works];

const areLateAtTheSameMoment = [
  { ...works, saveTakes: 25 },
  { ...works, saveTakes: 26 },
  isStuck,
  { ...works, pause: 20 },
  { ...works, pause: 4 },
];

const waitWhileOthersCome = [
  { ...works, saveTakes: 1 },
  isStuck,
  works,
  { ...works, pause: 2 },
  { ...works, pause: 25 },
  { ...works, pause: 25 },
  { ...works, pause: 25 },
];

describe("changes of one process", () => {
  it.prop([fc.array(call, { maxLength: 8, minLength: 2 })], {
    examples: [[waitTogether], [areLateAtTheSameMoment], [waitWhileOthersCome]],
    numRuns: 50,
  })(
    "are stored in the order of the calls, whichever of them get stuck",
    async (calls) => {
      useFakeTime();

      const { storable, stored } = await makeChanges(calls);

      expect(stored).toStrictEqual(storable);
    }
  );
});
