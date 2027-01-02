import { it } from "@fast-check/vitest";
import { apply } from "@louver/core/change/apply";
import type { ServeOptions } from "@louver/core/change/serve";
import { serve } from "@louver/core/change/serve";
import type { Json } from "@louver/core/json";
import {
  array,
  boolean,
  constantFrom,
  dictionary,
  integer,
  oneof,
  record,
  string,
} from "fast-check";
import { describe, expect } from "vite-plus/test";

import {
  at,
  checkout,
  editor,
  savedAfter,
  servedTo,
  turnOn,
} from "#test/setup/changes.ts";

const parts = 100_000;

const percent = integer({ max: parts, min: 0 }).map((part) => part / 1000);

const plan = constantFrom("free", "pro", "team");

const users = array(record({ key: string({ minLength: 1 }), plan }), {
  minLength: 1,
});

const where = constantFrom<NonNullable<ServeOptions["where"]>[]>(
  { plan: "pro" },
  { plan: ["pro", "team"] },
  [{ plan: "pro" }, { plan: "team" }]
);

const options = record({
  chosen: string({ minLength: 1 }),
  group: where,
  part: percent,
});

const anyValue = oneof(string(), integer());

const anyGroup = dictionary(
  constantFrom("plan", "country", "2", "1"),
  oneof(anyValue, array(anyValue, { minLength: 1 })),
  { minKeys: 1 }
);

const anyOptions = record(
  {
    percent: integer({ max: 100, min: 0 }),
    users: array(string({ minLength: 1 })),
    where: oneof(anyGroup, array(anyGroup, { minLength: 1 })),
  },
  { requiredKeys: [] }
);

const limits = {
  default: "none",
  key: "limits",
  parse: (value: Json) => value,
};

const seats = integer({ max: 80, min: 1 });

const limit = oneof(
  seats.map((count) => `plan-${count}`),
  seats.map((count) => `value-${count}`),
  seats.map((count) => `${count} seats`),
  seats.map((count) => ({ seats: count })),
  constantFrom("none", true, false)
);

const moreLimits = array(
  record({
    isOldest: boolean(),
    who: constantFrom<ServeOptions>(
      { percent: 0, users: ["ada"] },
      { percent: 100, users: ["ada"] },
      { percent: 100 }
    ),
    other: limit,
  }),
  { maxLength: 20, minLength: 1 }
);

const serveLimit = (value: Json, who: ServeOptions) =>
  serve(limits, { options: { ...who, replace: true }, value })("limits");

const fullFlag = savedAfter(
  ...Array.from({ length: 18 }, (_, index) => index + 1).flatMap((count) => [
    serveLimit(`value-${count}`, {}),
    serveLimit({ seats: count }, {}),
    serveLimit(`${count} seats`, {}),
  ])
);

const variantsIn = ({ flags }: typeof fullFlag) =>
  flags["limits"]?.variants ?? [];

const oldestIn = (saved: typeof fullFlag) =>
  variantsIn(saved)[0]?.value ?? "none";

describe(serve, () => {
  it.prop([users, percent, percent])(
    "keeps the value for everyone who has it if the percentage goes up",
    (everyone, one, other) => {
      const low = savedAfter(turnOn({ percent: Math.min(one, other) }));

      const high = savedAfter(
        turnOn({ percent: Math.min(one, other) }),
        turnOn({ percent: Math.max(one, other) })
      );

      const before = everyone.filter(
        (user) => servedTo(low, checkout, user) === true
      );

      expect(
        before.filter((user) => servedTo(high, checkout, user) !== true)
      ).toStrictEqual([]);
    }
  );

  it.prop([users, options])(
    "gives the value to the chosen users and to nobody outside the group",
    (everyone, { chosen, group, part }) => {
      const everyPart = savedAfter(turnOn({ where: group }));

      const saved = savedAfter(
        turnOn({ percent: part, users: [chosen, chosen], where: group })
      );

      expect(servedTo(saved, checkout, { key: chosen })).toBe(true);

      for (const user of everyone) {
        const isInGroup =
          user.plan === "pro" ||
          (user.plan === "team" && JSON.stringify(group).includes("team"));

        expect(servedTo(everyPart, checkout, user)).toBe(isInGroup);

        expect([user.key === chosen || isInGroup, false]).toContain(
          servedTo(saved, checkout, user)
        );
      }
    }
  );

  it.prop([anyOptions, anyOptions])(
    "replaces everything that a call before it wrote for the same value",
    (one, other) => {
      const last = turnOn(other);

      expect(savedAfter(turnOn(one), last).flags).toStrictEqual(
        savedAfter(last).flags
      );
    }
  );

  it.prop([moreLimits])(
    "keeps a full flag at 50 variants, and gives everyone the right value",
    (calls) => {
      let saved = fullFlag;

      for (const { isOldest, other, who } of calls) {
        const value = isOldest ? oldestIn(saved) : other;
        const others = value === true ? false : "none";
        const step = serveLimit(value, who);

        saved = apply(saved, step, { at, person: editor })?.next ?? saved;

        expect(variantsIn(saved)).toHaveLength(50);

        expect(servedTo(saved, limits, { key: "ada" })).toStrictEqual(value);

        expect(servedTo(saved, limits, { key: "ben" })).toStrictEqual(
          who.percent === 0 ? others : value
        );
      }
    }
  );
});
