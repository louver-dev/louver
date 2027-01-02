import { ContextKeyRpcs } from "./context-keys.ts";
import { MailRpcs } from "./mails.ts";
import { ManagementRpcs } from "./management.ts";
import { SetupRpcs, UserRpcs } from "./users.ts";

/** All calls of the Louver app. It serves them at `/louver/rpc`. */
export const AppRpcs = SetupRpcs.merge(
  UserRpcs,
  MailRpcs,
  ManagementRpcs,
  ContextKeyRpcs
);
