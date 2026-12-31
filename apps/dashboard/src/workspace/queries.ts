import * as Layer from "effect/Layer";

import { LiveClient } from "#dashboard/api/services/live-client.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { FlagQueries } from "#dashboard/flags/queries/flag-queries.ts";
import { ListEntries } from "#dashboard/projects/audit-log/list-entries.ts";
import { FindFlags } from "#dashboard/projects/queries/flags/find-flags.ts";
import { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import { GetConfig } from "#dashboard/projects/queries/flags/get-config.ts";
import { GetFlag } from "#dashboard/projects/queries/flags/get-flag.ts";
import { ListFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { FindNames } from "#dashboard/projects/queries/project/find-names.ts";
import { FindPeople } from "#dashboard/projects/queries/project/find-people.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { ListMembers } from "#dashboard/projects/queries/project/list-members.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";
import { ListUsers } from "#dashboard/projects/queries/project/list-users.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { FindUses } from "#dashboard/projects/queries/segments/find-uses.ts";
import { GetSegmentConfig } from "#dashboard/projects/queries/segments/get-segment-config.ts";
import { GetSegmentConfigs } from "#dashboard/projects/queries/segments/get-segment-configs.ts";
import { GetSegment } from "#dashboard/projects/queries/segments/get-segment.ts";
import { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";
import { SegmentsByKey } from "#dashboard/projects/queries/segments/segments-by-key.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

/** Every query that a page for signed-in people can use. All pages share their results. */
export const Queries = Layer.mergeAll(
  FindFlags.layer,
  FindNames.layer,
  FindOptions.layer,
  FindPeople.layer,
  FindUses.layer,
  FlagQueries,
  GetConfig.layer,
  GetCurrentUser.layer,
  GetFlag.layer,
  GetSegment.layer,
  GetSegmentConfig.layer,
  GetSegmentConfigs.layer,
  ListUsers.layer,
  ListEntries.layer,
  ListEnvironments.layer,
  ListFlags.layer,
  ListMembers.layer,
  ListPeople.layer,
  ListProjects.layer,
  ListSegments.layer,
  SegmentsByKey.layer,
  WatchVersion.layer
).pipe(Layer.provide([LiveClient.layer, LouverClient.layer]));
