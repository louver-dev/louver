import { attributes, enteredAttributes } from "#db/schema/sqlite/attributes.ts";
import { auditEvents, entryTimes } from "#db/schema/sqlite/audit.ts";
import { flagConfigs, flagRevisions, flags } from "#db/schema/sqlite/flags.ts";
import {
  environments,
  members,
  projects,
  sdkKeys,
} from "#db/schema/sqlite/projects.ts";
import {
  segmentConfigs,
  segmentRevisions,
  segments,
} from "#db/schema/sqlite/segments.ts";

export const tables = {
  attributes,
  auditEvents,
  enteredAttributes,
  entryTimes,
  environments,
  flagConfigs,
  flagRevisions,
  flags,
  members,
  projects,
  sdkKeys,
  segmentConfigs,
  segmentRevisions,
  segments,
};
