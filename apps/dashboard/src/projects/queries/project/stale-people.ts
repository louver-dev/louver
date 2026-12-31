import { FindNames } from "./find-names.ts";
import { FindPeople } from "./find-people.ts";
import { ListPeople } from "./list-people.ts";
import { ListUsers } from "./list-users.ts";

/** What a change of a user, or of what they may do, makes stale, for the `invalidates` of its command. */
export const stalePeople = () => [FindNames, FindPeople, ListPeople, ListUsers];
