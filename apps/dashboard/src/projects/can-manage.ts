import type { UserSchema } from "@louver/contracts/user/user";

import { rightsIn } from "./can-edit.ts";
import type { Members } from "./can-edit.ts";

/**
 * Tells if a person may change the settings of a project: its environments, SDK keys, members, and
 * the project itself. While the members are unknown the answer is no, and yes if they cannot be
 * read, because then the server decides.
 */
export const canManage = (user: typeof UserSchema.Type, members: Members) =>
  rightsIn({ adminsOnly: true }, user, members) === "edit";
