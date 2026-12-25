import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";

import { formatFor } from "../src/format.ts";

const dateOf = Fn.flow(DateTime.makeUnsafe<string>, DateTime.toDateUtc);
const now = dateOf("2026-12-25T23:30:00Z");

describe(formatFor, () => {
  it("writes a date in the language and the time zone", () => {
    expect(formatFor("en", "UTC").date(now)).toBe("Dec 25, 2026");
    expect(formatFor("de", "Europe/Berlin").date(now)).toBe("26.12.2026");

    expect(formatFor("de", "Europe/Berlin").dateTime(now)).toBe(
      "26.12.2026, 00:30"
    );
  });

  it("writes a day and a time of the time zone", () => {
    const english = formatFor("en", "UTC");
    const german = formatFor("de", "Europe/Berlin");

    expect(english.day(now)).toBe("Friday, December 25, 2026");
    expect(german.day(now)).toBe("Samstag, 26. Dezember 2026");
    expect(english.time(now)).toBe("11:30 PM");
    expect(german.time(now)).toBe("00:30");
  });

  it.for([
    { at: "2026-12-25T23:29:30Z", text: "now" },
    { at: "2026-12-25T23:18:00Z", text: "12 minutes ago" },
    { at: "2026-12-25T20:30:00Z", text: "3 hours ago" },
    { at: "2026-12-24T23:30:00Z", text: "yesterday" },
    { at: "2026-12-24T12:30:00Z", text: "yesterday" },
    { at: "2026-12-23T23:59:00Z", text: "2 days ago" },
    { at: "2026-12-27T00:30:00Z", text: "in 2 days" },
    { at: "2026-11-15T23:30:00Z", text: "40 days ago" },
    { at: "2026-11-09T23:30:00Z", text: "2 months ago" },
    { at: "2026-09-25T23:30:00Z", text: "3 months ago" },
    { at: "2026-12-28T23:30:00Z", text: "in 3 days" },
  ])("writes $at as $text", ({ at, text }) => {
    expect(formatFor("en", "UTC").relativeTime(dateOf(at), now)).toBe(text);
  });

  it("counts the days of the time zone", () => {
    expect(
      formatFor("en", "Europe/Berlin").relativeTime(
        dateOf("2026-12-24T22:30:00Z"),
        now
      )
    ).toBe("2 days ago");
  });

  it.for([
    { share: 0.0004, text: "0.04%" },
    { share: 0.000001, text: "0.001%" },
    { share: 0.994, text: "99%" },
    { share: 0.999, text: "99.9%" },
    { share: 0.9996, text: "99.96%" },
    { share: 0.99999, text: "99.999%" },
    { share: 0.999999, text: "99.999%" },
  ])("writes a share of $share as $text", ({ share, text }) => {
    expect(formatFor("en", "UTC").percent(share)).toBe(text);
  });

  it.effect.prop(
    "says 0% and 100% only for exactly that",
    {
      share: Schema.Finite.check(Schema.isBetween({ maximum: 1, minimum: 0 })),
    },
    ({ share }) =>
      Effect.sync(() => {
        const { percent } = formatFor("en", "UTC");

        expect(percent(share) === "0%").toBe(share === 0);
        expect(percent(share) === "100%").toBe(share === 1);
      })
  );

  it("writes numbers, shares and lists", () => {
    const { either, exactPercent, list, number, percent, percentNumber } =
      formatFor("de", "UTC");

    expect(number(12_480)).toBe("12.480");

    expect([percent(0.814), percent(0.024), percent(1)]).toStrictEqual([
      "81\u{A0}%",
      "2,4\u{A0}%",
      "100\u{A0}%",
    ]);

    expect([
      exactPercent(0.33333),
      exactPercent(0.25),
      percentNumber(0.33333),
    ]).toStrictEqual(["33,333\u{A0}%", "25\u{A0}%", "33,333"]);

    expect(either(["Mira", "Jonas", "Lena"])).toBe("Mira, Jonas oder Lena");

    expect(list(["Mira", "Jonas", "Lena"])).toBe("Mira, Jonas und Lena");
  });
});
