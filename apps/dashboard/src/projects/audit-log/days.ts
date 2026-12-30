import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Fn from "effect/Function";

import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type { AuditRecord } from "./directory.ts";

/** Puts entries of the same day together, in the time zone of the visitor, and names each day. */
export const daysOf = (
  entries: readonly AuditRecord[],
  options: { readonly i18n: Translator; readonly now: Date }
) => {
  const { i18n, now } = options;
  const texts = auditLogTexts(i18n);
  const today = i18n.day(now);

  const yesterday = Fn.pipe(
    DateTime.makeZonedUnsafe(now, { timeZone: i18n.timeZone }),
    DateTime.subtract({ days: 1 }),
    DateTime.toDateUtc,
    i18n.day
  );

  const titleOf = (day: string) => {
    if (day === today) {
      return texts.text("today", { day });
    }

    return day === yesterday ? texts.text("yesterday", { day }) : day;
  };

  return Fn.pipe(
    Arr.map(entries, (entry) => ({ day: i18n.day(entry.createdAt), entry })),
    Arr.chop((rest) => {
      const [{ day }] = rest;
      const [same, others] = Arr.span(rest, (one) => one.day === day);

      return [
        {
          day,
          entries: Arr.map(same, ({ entry }) => entry),
          title: titleOf(day),
        },
        others,
      ];
    })
  );
};
