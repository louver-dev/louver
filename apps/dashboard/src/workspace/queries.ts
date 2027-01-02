import * as Layer from "effect/Layer";

import { LiveClient } from "#dashboard/api/services/live-client.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { FlagQueries } from "#dashboard/flags/queries/flag-queries.ts";
import { FindFlags } from "#dashboard/projects/queries/flags/find-flags.ts";
import { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import { GetConfig } from "#dashboard/projects/queries/flags/get-config.ts";
import { GetFlag } from "#dashboard/projects/queries/flags/get-flag.ts";
import { ListFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { GetOwnRole } from "#dashboard/projects/queries/project/get-own-role.ts";
import { ListAttributes } from "#dashboard/projects/queries/project/list-attributes.ts";
import { ListEntries } from "#dashboard/projects/queries/project/list-entries.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { PeopleQueries } from "#dashboard/projects/queries/project/stale-people.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { ProjectQueries } from "#dashboard/projects/queries/projects/stale-projects.ts";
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
  FindOptions.layer,
  FindUses.layer,
  FlagQueries,
  PeopleQueries,
  ProjectQueries,
  GetConfig.layer,
  GetCurrentUser.layer,
  GetFlag.layer,
  GetOwnRole.layer,
  GetSegment.layer,
  GetSegmentConfig.layer,
  GetSegmentConfigs.layer,
  ListAttributes.layer,
  ListEntries.layer,
  ListEnvironments.layer,
  ListFlags.layer,
  ListSegments.layer,
  SegmentsByKey.layer,
  WatchVersion.layer
).pipe(Layer.provide([LiveClient.layer, LouverClient.layer]));
