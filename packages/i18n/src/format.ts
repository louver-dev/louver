import * as Arr from "effect/Array";
import * as Duration from "effect/Duration";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

const shortestInMonths = Duration.fromInputUnsafe("45 days");
const month = Duration.fromInputUnsafe("730 hours");
const day = Duration.days(1);
const hour = Duration.hours(1);
const minute = Duration.minutes(1);

const units = [
  { from: shortestInMonths, length: month, unit: "month" },
  { from: day, length: day, unit: "day" },
  { from: hour, length: hour, unit: "hour" },
  { from: minute, length: minute, unit: "minute" },
] as const;

const percentWithDecimal = 0.1;
const whole = 100;

/** Writes dates in one time zone, and everything in one language. */
export interface Format {
  /** A day, as in `Dec 25, 2026`. */
  readonly date: (at: Date) => string;

  /** A day with the time, as in `Dec 25, 2026, 4:07 AM`. */
  readonly dateTime: (at: Date) => string;

  /** The items with commas and the word for "or", as in `Mira, Jonas, or Lena`. */
  readonly either: (items: readonly string[]) => string;

  /** A share from 0 to 1 with up to three decimals, as in `33.333%`. */
  readonly exactPercent: (share: number) => string;

  /** The items with commas and the word for "and", as in `Mira, Jonas, and Lena`. */
  readonly list: (items: readonly string[]) => string;

  /** A number with the separators of the language, as in `12,480`. */
  readonly number: (value: number) => string;

  /** The number of a percent alone, as in `33.333`, for a field that has the sign beside it. */
  readonly percentNumber: (share: number) => string;

  /** A share from 0 to 1, as in `81%`. Below ten percent it keeps one decimal. */
  readonly percent: (share: number) => string;

  /** The time from `now` to `at` in minutes, hours, days or months, as in `3 days ago`. */
  readonly relativeTime: (at: Date, now: Date) => string;
}

export const formatFor = (language: string, timeZone: string) => {
  const date = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeZone,
  });

  const dateTime = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });

  const either = new Intl.ListFormat(language, { type: "disjunction" });
  const list = new Intl.ListFormat(language);
  const number = new Intl.NumberFormat(language);

  const percent = new Intl.NumberFormat(language, {
    maximumFractionDigits: 0,
    style: "percent",
  });

  const smallPercent = new Intl.NumberFormat(language, {
    maximumFractionDigits: 1,
    style: "percent",
  });

  const exactPercent = new Intl.NumberFormat(language, {
    maximumFractionDigits: 3,
    style: "percent",
  });

  const percentNumber = new Intl.NumberFormat(language, {
    maximumFractionDigits: 3,
    useGrouping: false,
  });

  const relative = new Intl.RelativeTimeFormat(language, { numeric: "auto" });

  const format: Format = {
    date: (at: Date) => date.format(at),

    dateTime: (at: Date) => dateTime.format(at),

    either: (items: readonly string[]) => either.format(items),

    exactPercent: (share: number) => exactPercent.format(share),

    list: (items: readonly string[]) => list.format(items),

    number: (value: number) => number.format(value),

    percent: (share: number) =>
      (share < percentWithDecimal ? smallPercent : percent).format(share),

    percentNumber: (share: number) => percentNumber.format(share * whole),

    relativeTime: (at: Date, now: Date) => {
      const distance = at.getTime() - now.getTime();

      return Fn.pipe(
        units,
        Arr.findFirst(
          ({ from }) => Math.abs(distance) >= Duration.toMillis(from)
        ),
        Option.match({
          onNone: () => relative.format(0, "second"),
          onSome: ({ length, unit }) =>
            relative.format(
              Math.round(distance / Duration.toMillis(length)),
              unit
            ),
        })
      );
    },
  };

  return format;
};
