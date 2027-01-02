import { AuditEventSchema } from "@louver/contracts/audit/event";
import { namedRecord } from "@louver/rpc/named-record";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { daysOf } from "#dashboard/projects/audit-log/days.ts";
import {
  isFull,
  logFilters,
  logSearchOf,
  toggleOption,
} from "#dashboard/projects/audit-log/log-filters.ts";
import type { LogRoute } from "#dashboard/projects/audit-log/log-filters.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { translator } from "#dashboard/texts/i18n.ts";
import { lena } from "#test/setup/kiosk.ts";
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
        namedRecord(
          entryOf(times.length - index, renamed, { createdAt: at(time) }),
          { environment: [], flag: [], people: [], project: [], segment: [] }
        )
      ),
      { i18n: translator({ timeZone, language: "en" }), now: at(now) }
    ),
    ({ entries, title }) => [title, entries.length]
  );

const filtersAt = (route: typeof LogRoute.Type) => {
  const search = logSearchOf(route);

  const facets = logFilters({
    search,
    chosen: [],
    environments: AsyncResult.initial(true),
    i18n: english,
    insiders: AsyncResult.initial(true),
    known: [],
    nameless: [],
    names: AsyncResult.success([lena]),
    people: AsyncResult.initial(true),
    typed: "",
  });

  return {
    facets,
    search,
    isFull: isFull(search),
    pick: (person: string) => toggleOption(search, "person", person),
  };
};

/** The filters after an address with this many people. Only Lena has a name. */
export const filtersFor = (people: number) =>
  filtersAt(
    AppRoute.InstallationLog({
      search: {
        about: [],
        person: Arr.makeBy(people, (index) => `person-${index}`),
      },
    })
  );

/** What a person can pick in the filter "About" of the log at `route`. */
export const subjectsAt = (route: typeof LogRoute.Type) =>
  Arr.flatMap(filtersAt(route).facets, ({ filter, items }) =>
    filter === "about" ? Arr.map(items, ({ label }) => label) : []
  );
