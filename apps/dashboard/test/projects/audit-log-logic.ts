import { AuditEventSchema } from "@louver/contracts/audit-event";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { daysOf } from "#dashboard/projects/audit-log/days.ts";
import { directoryOf } from "#dashboard/projects/audit-log/directory.ts";
import {
  isFull,
  logFilters,
  logSearchOf,
} from "#dashboard/projects/audit-log/log-filters.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { translator } from "#dashboard/texts/i18n.ts";
import { kiosk, lena, production } from "#test/setup/kiosk.ts";
import { entryOf } from "#test/setup/louver/audit-log.ts";
import { english } from "#test/setup/translators.ts";

const at = (text: string) => DateTime.toDateUtc(DateTime.makeUnsafe(text));

const renamed = AuditEventSchema.cases["user.renamed"].make({
  userId: lena.id,
});

/** The title of each day with the number of its changes. `times` are those of the changes, the newest first. */
export const daysIn = (
  timeZone: string,
  { now, times }: { readonly now: string; readonly times: readonly string[] }
) =>
  Arr.map(
    daysOf(
      Arr.map(times, (time, index) =>
        entryOf(times.length - index, renamed, { createdAt: at(time) })
      ),
      { i18n: translator({ timeZone, language: "en" }), now: at(now) }
    ),
    ({ entries, title }) => [title, entries.length]
  );

const saved = entryOf(
  1,
  AuditEventSchema.cases["flagConfig.saved"].make({
    environmentId: production.id,
    flagId: flagOf(1).id,
    projectId: kiosk.id,
    revision: 1,
  })
);

/** What the log knows about a flag that no list has, with these names of the project. */
export const missingFlag = (
  namesOf: Parameters<typeof directoryOf>[0]["namesOf"]
) =>
  directoryOf({
    namesOf,
    entries: [saved],
    people: AsyncResult.initial(true),
    projects: [kiosk],
  })(saved).flag.state;

/** The filters after an address with this many people. The list of people has only Lena. */
export const filtersFor = (people: number) => {
  const search = logSearchOf(
    AppRoute.InstallationLog({
      search: {
        about: [],
        person: Arr.makeBy(people, (index) => `person-${index}`),
      },
    })
  );

  const { pick } = logFilters({
    search,
    environments: AsyncResult.initial(true),
    i18n: english,
    people: AsyncResult.success([{ ...lena, canSignIn: true }]),
  });

  return { isFull: isFull(search), pick, search };
};
