import { FoundFlagSchema, NoFlagSchema } from "@louver/contracts/flag/by-key";
import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
  FlagRevisionSchema,
  RevisionConflict,
} from "@louver/contracts/flag/config";
import { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import {
  FlagDetailsSchema,
  FlagNotFound,
  FlagRefSchema,
  ProjectFlagSchema,
  VariantInUse,
} from "@louver/contracts/flag/flag";
import {
  FilterOptionsSchema,
  FlagPageSchema,
  RowCountSchema,
  SamePageSchema,
} from "@louver/contracts/flag/list/answer";
import { FlagCountSchema } from "@louver/contracts/flag/list/count";
import {
  ExistingQuestionSchema,
  FlagPlaceSchema,
} from "@louver/contracts/flag/list/existing";
import {
  FlagHitsSchema,
  HitsQuestionSchema,
} from "@louver/contracts/flag/list/hits";
import { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { ProjectIdSchema } from "@louver/contracts/id";
import { InvalidConfig, InvalidFlag } from "@louver/contracts/invalid-input";
import { KeyTaken } from "@louver/contracts/key";
import {
  NewDescriptionSchema,
  NewNameSchema,
} from "@louver/contracts/new-text";
import { Forbidden } from "@louver/contracts/project/access";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

const projectRef = { projectId: ProjectIdSchema };
const expectedRevision = Schema.Natural;

const details = {
  ...FlagDetailsSchema.fields,
  description: NewDescriptionSchema,
  name: NewNameSchema,
};

const flagMissing = [FlagNotFound, ProjectNotFound];
const configMissing = [EnvironmentNotFound, ...flagMissing];

export const flags = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(ProjectFlagSchema),
  }),
  Rpc.make("overview", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(FlagOverviewSchema),
  }),
  Rpc.make("page", {
    error: ProjectNotFound,
    payload: {
      ...FlagQuestionSchema.fields,
      known: Schema.optionalKey(FlagPageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([FlagPageSchema, SamePageSchema]),
  }),
  Rpc.make("filterOptions", {
    error: ProjectNotFound,
    payload: {
      ...FlagQuestionSchema.fields,
      filter: Schema.Literals(["maintainer", "tag"]),
      text: FlagQuestionSchema.fields.query,
    },
    success: FilterOptionsSchema,
  }),
  Rpc.make("hits", {
    error: ProjectNotFound,
    payload: HitsQuestionSchema,
    success: FlagHitsSchema,
  }),
  Rpc.make("byKey", {
    error: ProjectNotFound,
    payload: {
      ...projectRef,
      key: ProjectFlagSchema.fields.key,
      known: Schema.optionalKey(FoundFlagSchema.fields.digest),
    },
    success: Schema.Union([FoundFlagSchema, NoFlagSchema, SamePageSchema]),
  }),
  Rpc.make("count", {
    error: ProjectNotFound,
    payload: projectRef,
    success: FlagCountSchema,
  }),
  Rpc.make("existing", {
    error: ProjectNotFound,
    payload: ExistingQuestionSchema,
    success: Schema.Array(FlagPlaceSchema),
  }),
  Rpc.make("get", {
    error: Schema.Union(flagMissing),
    payload: FlagRefSchema,
    success: ProjectFlagSchema,
  }),
  Rpc.make("create", {
    error: Schema.Union([Forbidden, InvalidFlag, KeyTaken, ProjectNotFound]),
    payload: {
      ...projectRef,
      ...details,
      key: ProjectFlagSchema.fields.key,
    },
    success: ProjectFlagSchema,
  }),
  Rpc.make("update", {
    error: Schema.Union([
      Forbidden,
      InvalidFlag,
      RevisionConflict,
      VariantInUse,
      ...flagMissing,
    ]),
    payload: {
      ...FlagRefSchema.fields,
      ...details,
      expectedRevision,
    },
    success: ProjectFlagSchema,
  }),
  Rpc.make("delete", {
    error: Schema.Union([Forbidden, ...flagMissing]),
    payload: FlagRefSchema,
  }),
  Rpc.make("getConfig", {
    error: Schema.Union(configMissing),
    payload: FlagConfigRefSchema,
    success: CurrentConfigSchema,
  }),
  Rpc.make("saveConfig", {
    error: Schema.Union([
      Forbidden,
      InvalidConfig,
      RevisionConflict,
      ...configMissing,
    ]),
    payload: {
      ...FlagConfigRefSchema.fields,
      config: CurrentConfigSchema.fields.config,
      expectedRevision,
    },
    success: Schema.Struct({ revision: Schema.Natural }),
  }),
  Rpc.make("history", {
    error: Schema.Union(configMissing),
    payload: {
      ...FlagConfigRefSchema.fields,
      before: Schema.optionalKey(Schema.Natural),
    },
    success: Schema.Array(FlagRevisionSchema),
  }),
  Rpc.make("evaluate", {
    error: Schema.Union(configMissing),
    payload: {
      ...FlagConfigRefSchema.fields,
      context: EvaluationContextSchema,
    },
    success: ServedVariantSchema,
  })
).prefix("flags.");
