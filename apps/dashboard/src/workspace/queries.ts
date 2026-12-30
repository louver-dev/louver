import * as Layer from "effect/Layer";

import { LiveClient } from "../api/services/live-client.ts";
import { LouverClient } from "../api/services/louver-client.ts";
import { CurrentTime } from "../flags/queries/current-time.ts";
import { EvaluateFlag } from "../flags/queries/evaluate-flag.ts";
import { ExistingFlags } from "../flags/queries/existing-flags.ts";
import { ListRevisions } from "../flags/queries/list-revisions.ts";
import { WatchFlags } from "../flags/queries/watch-flags.ts";
import { ListEntries } from "../projects/audit-log/list-entries.ts";
import { ListNames } from "../projects/audit-log/list-names.ts";
import { FindFlags } from "../projects/queries/find-flags.ts";
import { FindOptions } from "../projects/queries/find-options.ts";
import { GetConfig } from "../projects/queries/get-config.ts";
import { GetFlag } from "../projects/queries/get-flag.ts";
import { GetSegmentConfig } from "../projects/queries/get-segment-config.ts";
import { GetSegmentConfigs } from "../projects/queries/get-segment-configs.ts";
import { ListAllMembers } from "../projects/queries/list-all-members.ts";
import { ListEnvironments } from "../projects/queries/list-environments.ts";
import { ListFlags } from "../projects/queries/list-flags.ts";
import { ListMembers } from "../projects/queries/list-members.ts";
import { ListPeople } from "../projects/queries/list-people.ts";
import { ListProjects } from "../projects/queries/list-projects.ts";
import { WatchSegments } from "../projects/queries/watch-segments.ts";
import { WatchVersion } from "../projects/queries/watch-version.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";

/** Every query that a page for signed-in people can use. All pages share their results. */
export const Queries = Layer.mergeAll(
  CurrentTime.layer,
  EvaluateFlag.layer,
  ExistingFlags.layer,
  FindFlags.layer,
  FindOptions.layer,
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
  ListRevisions.layer,
  WatchFlags.layer,
  WatchSegments.layer,
  WatchVersion.layer
).pipe(Layer.provide([LiveClient.layer, LouverClient.layer]));
