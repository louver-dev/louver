import { ContextKeyRpcs } from "@louver/rpc/context-keys";
import { CurrentUser } from "@louver/rpc/current-user";
import { LiveRpcs } from "@louver/rpc/live";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Attributes } from "#server/attribute/attributes.ts";
import { namedRevisions } from "#server/audit/named-revisions.ts";
import { ContextKeys } from "#server/context-key/context-keys.ts";
import { Flags } from "#server/flag/flags.ts";
import { FlagLists } from "#server/flag/lists.ts";
import { FlagLookup } from "#server/flag/lookup.ts";
import { SegmentUses } from "#server/flag/segment-uses.ts";
import { ProjectList } from "#server/project-list/project-list.ts";
import { AuditLog } from "#server/project/audit-log.ts";
import { EntryTimes } from "#server/project/entry-times.ts";
import { Environments } from "#server/project/environments.ts";
import { Members } from "#server/project/members.ts";
import { NamedAuditLog } from "#server/project/named-audit-log.ts";
import { Projects } from "#server/project/projects.ts";
import { SdkKeyList } from "#server/sdk/key-list.ts";
import { SdkKeys } from "#server/sdk/keys.ts";
import { SegmentLists } from "#server/segment/lists.ts";
import { Segments } from "#server/segment/segments.ts";
import { LiveVersions } from "#server/watch/live-versions.ts";

export const ManagementHandlers = ManagementRpcs.toLayer(
  Effect.gen(function* () {
    const attributes = yield* Attributes;
    const auditLog = yield* NamedAuditLog;
    const entryTimes = yield* EntryTimes;
    const environments = yield* Environments;

    const { flags, lists, lookup } = yield* Effect.all(
      { flags: Flags, lists: FlagLists, lookup: FlagLookup },
      { concurrency: 1 }
    );

    const members = yield* Members;
    const named = yield* namedRevisions;
    const projectList = yield* ProjectList;
    const projects = yield* Projects;
    const sdkKeyList = yield* SdkKeyList;
    const sdkKeys = yield* SdkKeys;
    const segments = yield* Segments;
    const segmentLists = yield* SegmentLists;
    const segmentUses = yield* SegmentUses;

    return ManagementRpcs.of({
      "attributes.delete": attributes.delete,
      "attributes.enter": attributes.enter,
      "attributes.list": attributes.list,
      "attributes.page": attributes.page,
      "auditLog.ofInstallation": auditLog.ofInstallation,
      "auditLog.ofProject": auditLog.ofProject,
      "auditLog.setTimes": entryTimes.set,
      "auditLog.times": entryTimes.load,
      "environments.create": environments.create,
      "environments.delete": environments.delete,
      "environments.list": ({ projectId }) => environments.list(projectId),
      "environments.rename": environments.rename,
      "environments.setAdminsOnly": environments.setAdminsOnly,
      "flags.byKey": lookup.byKey,
      "flags.count": lookup.count,
      "flags.create": flags.create,
      "flags.delete": flags.delete,
      "flags.evaluate": flags.evaluate,
      "flags.filterOptions": lists.options,
      "flags.get": flags.get,
      "flags.getConfig": flags.getConfig,
      "flags.history": (place) => Effect.flatMap(flags.history(place), named),
      "flags.hits": lists.hits,
      "flags.page": lists.page,
      "flags.saveConfig": flags.saveConfig,
      "flags.update": flags.update,
      "members.add": members.add,
      "members.ownRole": ({ projectId }) =>
        Effect.flatMap(CurrentUser, ({ id }) =>
          members.roleOf({ projectId, userId: id })
        ),
      "members.remove": members.remove,
      "members.set": members.set,
      "projects.byKey": projects.byKey,
      "projects.create": projects.create,
      "projects.delete": ({ projectId }) => projects.delete(projectId),
      "projects.page": projectList.page,
      "projects.rename": projects.rename,
      "sdkKeys.create": sdkKeys.create,
      "sdkKeys.delete": sdkKeys.delete,
      "sdkKeys.page": sdkKeyList.page,
      "segments.byKey": segmentLists.byKey,
      "segments.byKeys": segmentLists.byKeys,
      "segments.create": segments.create,
      "segments.delete": segments.delete,
      "segments.get": segments.get,
      "segments.getConfig": segments.getConfig,
      "segments.history": (place) =>
        Effect.flatMap(segments.history(place), named),
      "segments.page": segmentLists.page,
      "segments.saveConfig": segments.saveConfig,
      "segments.update": segments.update,
      "segments.uses": segmentUses.find,
    });
  })
).pipe(
  Layer.provide([
    Attributes.layer,
    NamedAuditLog.layer.pipe(Layer.provide(AuditLog.layer)),
    EntryTimes.layer,
    Environments.layer,
    FlagLists.layer,
    FlagLookup.layer,
    Flags.layer,
    Members.layer,
    ProjectList.layer,
    Projects.layer,
    SdkKeyList.layer,
    SdkKeys.layer,
    SegmentLists.layer,
    Segments.layer,
    SegmentUses.layer,
  ])
);

export const ContextKeyHandlers = ContextKeyRpcs.toLayer(
  Effect.map(ContextKeys, (contextKeys) =>
    ContextKeyRpcs.of({
      "contextKeys.delete": contextKeys.delete,
      "contextKeys.search": contextKeys.search,
    })
  )
).pipe(Layer.provide(ContextKeys.layer));

export const LiveHandlers = LiveRpcs.toLayer(
  Effect.map(LiveVersions, ({ follow }) =>
    LiveRpcs.of({ "live.watch": follow })
  )
).pipe(Layer.provide(LiveVersions.layer));
