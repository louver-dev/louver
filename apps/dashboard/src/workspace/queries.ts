import * as Layer from "effect/Layer";

import { LiveClient } from "#dashboard/api/services/live-client.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { FlagQueries } from "#dashboard/flags/queries/flag-queries.ts";
import { ListEntries } from "#dashboard/projects/audit-log/list-entries.ts";
import { ListNames } from "#dashboard/projects/audit-log/list-names.ts";
import { FindFlags } from "#dashboard/projects/queries/find-flags.ts";
import { FindOptions } from "#dashboard/projects/queries/find-options.ts";
import { GetConfig } from "#dashboard/projects/queries/get-config.ts";
import { GetFlag } from "#dashboard/projects/queries/get-flag.ts";
import { GetSegmentConfig } from "#dashboard/projects/queries/get-segment-config.ts";
import { GetSegmentConfigs } from "#dashboard/projects/queries/get-segment-configs.ts";
import { ListAllMembers } from "#dashboard/projects/queries/list-all-members.ts";
import { ListEnvironments } from "#dashboard/projects/queries/list-environments.ts";
import { ListFlags } from "#dashboard/projects/queries/list-flags.ts";
import { ListMembers } from "#dashboard/projects/queries/list-members.ts";
import { ListPeople } from "#dashboard/projects/queries/list-people.ts";
import { ListProjects } from "#dashboard/projects/queries/list-projects.ts";
import { WatchSegments } from "#dashboard/projects/queries/watch-segments.ts";
import { WatchVersion } from "#dashboard/projects/queries/watch-version.ts";
import { FindUses } from "#dashboard/segments/uses/find-uses.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

/** Every query that a page for signed-in people can use. All pages share their results. */
export const Queries = Layer.mergeAll(
  FindFlags.layer,
  FindOptions.layer,
  FindUses.layer,
  FlagQueries,
  GetConfig.layer,
  GetCurrentUser.layer,
  GetFlag.layer,
  GetSegmentConfig.layer,
  GetSegmentConfigs.layer,
  ListAllMembers.layer,
  ListEntries.layer,
  ListEnvironments.layer,
  ListFlags.layer,
  ListNames.layer,
  ListMembers.layer,
  ListPeople.layer,
  ListProjects.layer,
  WatchSegments.layer,
  WatchVersion.layer
).pipe(Layer.provide([LiveClient.layer, LouverClient.layer]));
