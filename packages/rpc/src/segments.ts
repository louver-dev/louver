import { RevisionConflict } from "@louver/contracts/flag/config";
import { ProjectIdSchema } from "@louver/contracts/id";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import { KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import { ProjectNotFound } from "@louver/contracts/project/project";
import {
  CurrentSegmentConfigSchema,
  SegmentConfigRefSchema,
  SegmentRevisionSchema,
} from "@louver/contracts/segment/config";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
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

const projectRef = { projectId: ProjectIdSchema };

const segmentMissing = [ProjectNotFound, SegmentNotFound];
const configMissing = [EnvironmentNotFound, ...segmentMissing];

export const segments = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(ProjectSegmentSchema),
  }),
  Rpc.make("overview", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(SegmentOverviewSchema),
  }),
  Rpc.make("get", {
    error: Schema.Union(segmentMissing),
    payload: SegmentRefSchema,
    success: ProjectSegmentSchema,
  }),
  Rpc.make("create", {
    error: Schema.Union([Forbidden, KeyTaken, ProjectNotFound]),
    payload: {
      ...projectRef,
      ...SegmentDetailsSchema.fields,
      key: ProjectSegmentSchema.fields.key,
    },
    success: ProjectSegmentSchema,
  }),
  Rpc.make("update", {
    error: Schema.Union([Forbidden, ...segmentMissing]),
    payload: { ...SegmentRefSchema.fields, ...SegmentDetailsSchema.fields },
    success: ProjectSegmentSchema,
  }),
  Rpc.make("delete", {
    error: Schema.Union([Forbidden, SegmentInUse, ...segmentMissing]),
    payload: SegmentRefSchema,
  }),
  Rpc.make("getConfig", {
    error: Schema.Union(configMissing),
    payload: SegmentConfigRefSchema,
    success: CurrentSegmentConfigSchema,
  }),
  Rpc.make("saveConfig", {
    error: Schema.Union([
      Forbidden,
      InvalidConfig,
      RevisionConflict,
      ...configMissing,
    ]),
    payload: {
      ...SegmentConfigRefSchema.fields,
      config: CurrentSegmentConfigSchema.fields.config,
      expectedRevision: Schema.Natural,
    },
    success: CurrentSegmentConfigSchema,
  }),
  Rpc.make("history", {
    error: Schema.Union(configMissing),
    payload: {
      ...SegmentConfigRefSchema.fields,
      before: Schema.optionalKey(Schema.Natural),
    },
    success: Schema.Array(SegmentRevisionSchema),
  })
).prefix("segments.");
