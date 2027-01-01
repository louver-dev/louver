import type { UserSchema } from "@louver/contracts/user/user";

import { rightsIn } from "./can-edit.ts";
import type { OwnRole } from "./can-edit.ts";

/**
 * Tells if a person may change the settings of a project: its environments, SDK keys, members, and
 * the project itself. While the role is unknown the answer is no, and yes if it cannot be
 * read, because then the server decides.
 */
export const canManage = (user: typeof UserSchema.Type, role: OwnRole) =>
  rightsIn({ adminsOnly: true }, user, role) === "edit";
