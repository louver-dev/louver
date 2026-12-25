import * as DateTime from "effect/DateTime";
import * as Fn from "effect/Function";
import { describe, expect, it } from "vite-plus/test";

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

  it.for([
    { at: "2026-12-25T23:29:30Z", text: "now" },
    { at: "2026-12-25T23:18:00Z", text: "12 minutes ago" },
    { at: "2026-12-25T20:30:00Z", text: "3 hours ago" },
    { at: "2026-12-24T23:30:00Z", text: "yesterday" },
    { at: "2026-11-15T23:30:00Z", text: "40 days ago" },
    { at: "2026-09-25T23:30:00Z", text: "3 months ago" },
    { at: "2026-12-28T23:30:00Z", text: "in 3 days" },
  ])("writes $at as $text", ({ at, text }) => {
    expect(formatFor("en", "UTC").relativeTime(dateOf(at), now)).toBe(text);
  });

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
