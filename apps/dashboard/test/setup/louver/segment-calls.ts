import { RevisionConflict } from "@louver/contracts/flag/config";
import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import {
  CurrentSegmentConfigSchema,
  SegmentConfigRefSchema,
  SegmentRevisionSchema,
} from "@louver/contracts/segment/config";
import {
  ProjectSegmentSchema,
  SegmentDetailsSchema,
  SegmentInUse,
  SegmentNotFound,
  SegmentRefSchema,
} from "@louver/contracts/segment/segment";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

export const segmentCalls = RpcGroup.make(
  Rpc.make("segments.create", {
    error: Schema.Union([Forbidden, KeyTaken]),
    payload: {
      ...SegmentDetailsSchema.fields,
      key: EntityKeySchema,
      projectId: ProjectIdSchema,
    },
    success: ProjectSegmentSchema,
  }),
  Rpc.make("segments.delete", {
    error: Schema.Union([Forbidden, SegmentInUse, SegmentNotFound]),
    payload: SegmentRefSchema,
  }),
  Rpc.make("segments.getConfig", {
    error: SegmentNotFound,
    payload: SegmentConfigRefSchema,
    success: CurrentSegmentConfigSchema,
  }),
  Rpc.make("segments.history", {
    error: SegmentNotFound,
    payload: {
      ...SegmentConfigRefSchema.fields,
      before: Schema.optionalKey(Schema.Natural),
    },
    success: Schema.Array(SegmentRevisionSchema),
  }),
  Rpc.make("segments.list", {
    payload: { projectId: ProjectIdSchema },
    success: Schema.Array(ProjectSegmentSchema),
  }),
  Rpc.make("segments.saveConfig", {
    error: Schema.Union([Forbidden, RevisionConflict, SegmentNotFound]),
    payload: {
      ...SegmentConfigRefSchema.fields,
      config: CurrentSegmentConfigSchema.fields.config,
      expectedRevision: Schema.Natural,
    },
    success: CurrentSegmentConfigSchema,
  }),
  Rpc.make("segments.update", {
    error: Schema.Union([Forbidden, RevisionConflict, SegmentNotFound]),
    payload: {
      ...SegmentRefSchema.fields,
      ...SegmentDetailsSchema.fields,
      expectedRevision: Schema.Natural,
    },
    success: ProjectSegmentSchema,
  })
);
