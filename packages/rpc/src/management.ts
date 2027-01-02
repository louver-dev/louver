import { Authenticated } from "./authenticated.ts";
import { attributes } from "./management/attributes.ts";
import { auditLog } from "./management/audit-log.ts";
import { flags } from "./management/flags.ts";
import { environments, members, projects } from "./management/projects.ts";
import { sdkKeys } from "./management/sdk-keys.ts";
import { segments } from "./management/segments.ts";

/** The calls that manage projects, environments, flags, members, segments, and SDK keys, and that read the audit log and what apps say about their attributes. All of them need a session. Use the payload schemas to check a form before you send it, because a payload that is not valid causes a defect and not a typed error. */
export const ManagementRpcs = projects
  .merge(members, environments, flags, sdkKeys, segments, attributes, auditLog)
  .middleware(Authenticated);
