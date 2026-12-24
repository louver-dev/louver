import { auditLog } from "./audit-log.ts";
import { Authenticated } from "./authenticated.ts";
import { flags } from "./flags.ts";
import { environments, members, projects } from "./projects.ts";
import { sdkKeys } from "./sdk-keys.ts";
import { segments } from "./segments.ts";

/** The calls that manage projects, environments, flags, members, segments, and SDK keys, and that read the audit log. All of them need a session. Use the payload schemas to check a form before you send it, because a payload that is not valid causes a defect and not a typed error. */
export const ManagementRpcs = projects
  .merge(members, environments, flags, sdkKeys, segments, auditLog)
  .middleware(Authenticated);
