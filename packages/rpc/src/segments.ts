import { RevisionConflict } from "@louver/contracts/flag/config";
import {
  ExistingSegmentsSchema,
  SegmentPlaceSchema,
} from "@louver/contracts/flag/list/existing";
import {
  SegmentUsesSchema,
  UsesCallSchema,
} from "@louver/contracts/flag/list/segment-uses";
import { ProjectIdSchema } from "@louver/contracts/id";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import { KeyTaken } from "@louver/contracts/key";
import { RowCountSchema, SamePageSchema } from "@louver/contracts/list/answer";
import { ListQuestionSchema } from "@louver/contracts/list/question";
import {
  NewDescriptionSchema,
  NewNameSchema,
} from "@louver/contracts/new-text";
import { Forbidden } from "@louver/contracts/project/access";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import { ProjectNotFound } from "@louver/contracts/project/project";
import {
  FoundSegmentSchema,
  NoSegmentSchema,
  SegmentsByKeySchema,
  SegmentsQuestionSchema,
} from "@louver/contracts/segment/by-key";
import {
  CurrentSegmentConfigSchema,
  SegmentConfigRefSchema,
  SegmentRevisionSchema,
} from "@louver/contracts/segment/config";
import { SegmentPageSchema } from "@louver/contracts/segment/list/answer";
import {
  ProjectSegmentSchema,
  SegmentInUse,
  SegmentNotFound,
  SegmentRefSchema,
} from "@louver/contracts/segment/segment";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

const projectRef = { projectId: ProjectIdSchema };

const details = { description: NewDescriptionSchema, name: NewNameSchema };

const segmentMissing = [ProjectNotFound, SegmentNotFound];
const configMissing = [EnvironmentNotFound, ...segmentMissing];

export const segments = RpcGroup.make(
  Rpc.make("existing", {
    error: ProjectNotFound,
    payload: ExistingSegmentsSchema,
    success: Schema.Array(SegmentPlaceSchema),
  }),
  Rpc.make("page", {
    error: ProjectNotFound,
    payload: {
      ...ListQuestionSchema.fields,
      known: Schema.optionalKey(SegmentPageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([SegmentPageSchema, SamePageSchema]),
  }),
  Rpc.make("byKey", {
    error: ProjectNotFound,
    payload: {
      ...projectRef,
      key: ProjectSegmentSchema.fields.key,
      known: Schema.optionalKey(FoundSegmentSchema.fields.digest),
    },
    success: Schema.Union([
      FoundSegmentSchema,
      NoSegmentSchema,
      SamePageSchema,
    ]),
  }),
  Rpc.make("byKeys", {
    error: ProjectNotFound,
    payload: SegmentsQuestionSchema,
    success: SegmentsByKeySchema,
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
      ...details,
      key: ProjectSegmentSchema.fields.key,
    },
    success: ProjectSegmentSchema,
  }),
  Rpc.make("update", {
    error: Schema.Union([Forbidden, RevisionConflict, ...segmentMissing]),
    payload: {
      ...SegmentRefSchema.fields,
      ...details,
      expectedRevision: Schema.Natural,
    },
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
    success: Schema.Struct({ revision: Schema.Natural }),
  }),
  Rpc.make("history", {
    error: Schema.Union(configMissing),
    payload: {
      ...SegmentConfigRefSchema.fields,
      before: Schema.optionalKey(Schema.Natural),
    },
    success: Schema.Array(
      Schema.Struct({
        ...SegmentRevisionSchema.fields,
        actorName: Schema.optionalKey(Schema.String),
      })
    ),
  }),
  Rpc.make("uses", {
    error: Schema.Union(segmentMissing),
    payload: UsesCallSchema,
    success: Schema.Union([SegmentUsesSchema, SamePageSchema]),
  })
).prefix("segments.");
