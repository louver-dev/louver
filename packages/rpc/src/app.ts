import { ManagementRpcs } from "#rpc/management.ts";
import { SetupRpcs, UserRpcs } from "#rpc/users.ts";

/** All calls of the Louver app. It serves them at `/louver/rpc`. */
export const AppRpcs = SetupRpcs.merge(UserRpcs, ManagementRpcs);
