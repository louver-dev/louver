import * as Layer from "effect/Layer";

import { FindNames } from "./find-names.ts";
import { FindPeople } from "./find-people.ts";
import { ListMembers } from "./list-members.ts";
import { ListUsers } from "./list-users.ts";

/** Every query for people. */
export const PeopleQueries = Layer.mergeAll(
  FindNames.layer,
  FindPeople.layer,
  ListMembers.layer,
  ListUsers.layer
);

/** What a change of a user, or of what they may do, makes stale, for the `invalidates` of its command. */
export const stalePeople = () => [
  FindNames,
  FindPeople,
  ListMembers,
  ListUsers,
];
