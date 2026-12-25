import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

const shortestInMonths = Duration.fromInputUnsafe("45 days");
const month = Duration.fromInputUnsafe("730 hours");
const oneDay = Duration.days(1);
const hour = Duration.hours(1);
const minute = Duration.minutes(1);

const units = [
  { from: shortestInMonths, length: month, unit: "month" },
  { from: hour, length: hour, unit: "hour" },
  { from: minute, length: minute, unit: "minute" },
] as const;

const percentWithDecimal = 0.1;
const half = 0.5;
const mostDecimals = 3;
const whole = 100;

/** Writes dates in one time zone, and everything in one language. */
export interface Format {
  /** A day, as in `Dec 25, 2026`. */
  readonly date: (at: Date) => string;

  /** A day with the day of the week, as in `Friday, December 25, 2026`. */
  readonly day: (at: Date) => string;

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

  /** A share from 0 to 1, as in `81%`. Below ten percent it keeps one decimal. Only 0 reads as `0%` and only 1 as `100%`, a share close to them gets more decimals, as in `99.9%`. */
  readonly percent: (share: number) => string;

  /** The time from `now` to `at` in minutes, hours, days or months, as in `3 days ago`. Days are those of the calendar in the time zone, so `yesterday` is never the day before. */
  readonly relativeTime: (at: Date, now: Date) => string;

  /** The time of a day alone, as in `4:07 AM`. */
  readonly time: (at: Date) => string;
}

const percentsFor = (language: string) => {
  const withDecimals = (
    decimals: number,
    roundingMode: "ceil" | "floor" | "halfExpand" = "halfExpand"
  ) =>
    new Intl.NumberFormat(language, {
      roundingMode,
      maximumFractionDigits: decimals,
      signDisplay: "negative",
      style: "percent",
    });

  const exact = withDecimals(mostDecimals);

  const byDecimals = Arr.makeBy(mostDecimals, (decimals) =>
    withDecimals(decimals)
  );

  const ends = Arr.map([0, 1], (share) => withDecimals(0).format(share));
  const aboveNothing = withDecimals(mostDecimals, "ceil");
  const belowWhole = withDecimals(mostDecimals, "floor");

  const inBetween = (share: number) =>
    Fn.pipe(
      Arr.drop(byDecimals, Number(share < percentWithDecimal)),
      Arr.map((format) => format.format(share)),
      Arr.findFirst((text) => !Arr.contains(ends, text)),
      Option.getOrElse(() =>
        (share < half ? aboveNothing : belowWhole).format(share)
      )
    );

  return {
    exactPercent: (share: number) => exact.format(share),
    percent: (share: number) =>
      share > 0 && share < 1 ? inBetween(share) : exact.format(share),
  };
};

const relativeTimeFor = (language: string, timeZone: string) => {
  const named = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const counted = new Intl.RelativeTimeFormat(language);

  const dayOf = (at: Date) =>
    Fn.pipe(
      DateTime.makeZonedUnsafe(at, { timeZone }),
      DateTime.removeTime,
      DateTime.toEpochMillis
    );

  return (at: Date, now: Date) => {
    const distance = at.getTime() - now.getTime();
    const length = Duration.millis(Math.abs(distance));

    if (
      Duration.isGreaterThanOrEqualTo(length, oneDay) &&
      Duration.isLessThan(length, shortestInMonths)
    ) {
      const days = (dayOf(at) - dayOf(now)) / Duration.toMillis(oneDay);

      return named.format(Math.round(days), "day");
    }

    return Fn.pipe(
      units,
      Arr.findFirst(({ from }) =>
        Duration.isGreaterThanOrEqualTo(length, from)
      ),
      Option.match({
        onNone: () => named.format(0, "second"),
        onSome: ({ length: one, unit }) =>
          counted.format(Math.round(distance / Duration.toMillis(one)), unit),
      })
    );
  };
};

export const formatFor = (language: string, timeZone: string) => {
  const date = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeZone,
  });

  const day = new Intl.DateTimeFormat(language, {
    dateStyle: "full",
    timeZone,
  });

  const time = new Intl.DateTimeFormat(language, {
    timeStyle: "short",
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

  const { exactPercent, percent } = percentsFor(language);
  const relativeTime = relativeTimeFor(language, timeZone);

  const percentNumber = new Intl.NumberFormat(language, {
    maximumFractionDigits: 3,
    useGrouping: false,
  });

  const format: Format = {
    date: (at: Date) => date.format(at),

    dateTime: (at: Date) => dateTime.format(at),

    day: (at: Date) => day.format(at),

    either: (items: readonly string[]) => either.format(items),

    exactPercent: (share: number) => exactPercent(share),

    list: (items: readonly string[]) => list.format(items),

    number: (value: number) => number.format(value),

    percent: (share: number) => percent(share),

    percentNumber: (share: number) => percentNumber.format(share * whole),

    relativeTime: (at: Date, now: Date) => relativeTime(at, now),

    time: (at: Date) => time.format(at),
  };

  return format;
};
