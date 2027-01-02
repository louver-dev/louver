import * as Query from "effect/ui/Query";

import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";

import { ListEntries } from "./list-entries.ts";
import { stalePeople } from "./stale-people.ts";

/** For the `tags` of a query outside of `projects` that shows names of people. */
export const ShowsNames = Query.Tag("people/ShowsNames");

/** Everything that shows names of people, for the `invalidates` of a command that changes a name or takes one out. */
export const staleNames = () => [
  ListEntries,
  ShowsNames,
  ...staleFlags(),
  ...stalePeople(),
];
