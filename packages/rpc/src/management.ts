import { Forbidden } from "@louver/contracts/access";
import {
  EnvironmentNotFound,
  EnvironmentRefSchema,
  EnvironmentSchema,
} from "@louver/contracts/environment";
import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
  FlagRevisionSchema,
  RevisionConflict,
} from "@louver/contracts/flag-config";
import { ProjectIdSchema } from "@louver/contracts/id";
import { InvalidConfig, InvalidFlag } from "@louver/contracts/invalid-input";
import { KeyTaken } from "@louver/contracts/key";
import {
  MemberNotFound,
  MemberRefSchema,
  MemberSchema,
} from "@louver/contracts/member";
import { ProjectNotFound, ProjectSchema } from "@louver/contracts/project";
import {
  FlagDetailsSchema,
  FlagNotFound,
  FlagRefSchema,
  ProjectFlagSchema,
  VariantInUse,
} from "@louver/contracts/project-flag";
import {
  SdkKeyNotFound,
  SdkKeyRefSchema,
  SdkKeySchema,
} from "@louver/contracts/sdk-key";
import { SdkSecretSchema } from "@louver/contracts/sdk-secret";
import { UserNotFound } from "@louver/contracts/user";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { Authenticated } from "#rpc/authenticated.ts";

const projectRef = { projectId: ProjectIdSchema };
const expectedRevision = Schema.Natural;

const environmentMissing = [EnvironmentNotFound, ProjectNotFound];
const flagMissing = [FlagNotFound, ProjectNotFound];
const configMissing = [EnvironmentNotFound, ...flagMissing];

const projects = RpcGroup.make(
  Rpc.make("list", { success: Schema.Array(ProjectSchema) }),
  Rpc.make("create", {
    error: Schema.Union([Forbidden, KeyTaken]),
    payload: Struct.pick(ProjectSchema.fields, ["key", "name"]),
    success: ProjectSchema,
  }),
  Rpc.make("rename", {
    error: Schema.Union([Forbidden, ProjectNotFound]),
    payload: { ...projectRef, name: ProjectSchema.fields.name },
    success: ProjectSchema,
  }),
  Rpc.make("delete", {
    error: Schema.Union([Forbidden, ProjectNotFound]),
    payload: projectRef,
  })
).prefix("projects.");

const members = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(MemberSchema),
  }),
  Rpc.make("set", {
    error: Schema.Union([Forbidden, ProjectNotFound, UserNotFound]),
    payload: MemberSchema,
    success: MemberSchema,
  }),
  Rpc.make("remove", {
    error: Schema.Union([Forbidden, MemberNotFound, ProjectNotFound]),
    payload: MemberRefSchema,
  })
).prefix("members.");

const environments = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(EnvironmentSchema),
  }),
  Rpc.make("create", {
    error: Schema.Union([Forbidden, KeyTaken, ProjectNotFound]),
    payload: Struct.pick(EnvironmentSchema.fields, [
      "key",
      "name",
      "projectId",
    ]),
    success: EnvironmentSchema,
  }),
  Rpc.make("rename", {
    error: Schema.Union([Forbidden, ...environmentMissing]),
    payload: {
      ...EnvironmentRefSchema.fields,
      name: EnvironmentSchema.fields.name,
    },
    success: EnvironmentSchema,
  }),
  Rpc.make("setAdminsOnly", {
    error: Schema.Union([Forbidden, ...environmentMissing]),
    payload: {
      ...EnvironmentRefSchema.fields,
      adminsOnly: EnvironmentSchema.fields.adminsOnly,
    },
    success: EnvironmentSchema,
  }),
  Rpc.make("delete", {
    error: Schema.Union([Forbidden, ...environmentMissing]),
    payload: EnvironmentRefSchema,
  })
).prefix("environments.");

const flags = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(ProjectFlagSchema),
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
      ...FlagDetailsSchema.fields,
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
      ...FlagDetailsSchema.fields,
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
    success: CurrentConfigSchema,
  }),
  Rpc.make("history", {
    error: Schema.Union(configMissing),
    payload: {
      ...FlagConfigRefSchema.fields,
      before: Schema.optionalKey(Schema.Natural),
    },
    success: Schema.Array(FlagRevisionSchema),
  })
).prefix("flags.");

const sdkKeys = RpcGroup.make(
  Rpc.make("list", {
    error: Schema.Union(environmentMissing),
    payload: EnvironmentRefSchema,
    success: Schema.Array(SdkKeySchema),
  }),
  Rpc.make("create", {
    error: Schema.Union([Forbidden, ...environmentMissing]),
    payload: {
      ...EnvironmentRefSchema.fields,
      ...Struct.pick(SdkKeySchema.fields, ["kind", "name"]),
    },
    success: Schema.Struct({ key: SdkKeySchema, secret: SdkSecretSchema }),
  }),
  Rpc.make("delete", {
    error: Schema.Union([Forbidden, SdkKeyNotFound, ...environmentMissing]),
    payload: SdkKeyRefSchema,
  })
).prefix("sdkKeys.");

/** The calls that manage projects, environments, flags, members, and SDK keys. All of them need a session. Use the payload schemas to check a form before you send it, because a payload that is not valid causes a defect and not a typed error. */
export const ManagementRpcs = projects
  .merge(members, environments, flags, sdkKeys)
  .middleware(Authenticated);
