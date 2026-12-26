import { ProjectIdSchema } from "@louver/contracts/id";
import { KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import {
  EnvironmentNotFound,
  EnvironmentRefSchema,
  EnvironmentSchema,
  NameTaken,
} from "@louver/contracts/project/environment";
import {
  AlreadyMember,
  MemberNotFound,
  MemberRefSchema,
  MemberSchema,
} from "@louver/contracts/project/member";
import {
  InvalidProject,
  NewProjectSchema,
  ProjectNotFound,
  ProjectSchema,
} from "@louver/contracts/project/project";
import { UserNotFound } from "@louver/contracts/user/user";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

const projectRef = { projectId: ProjectIdSchema };
const environmentMissing = [EnvironmentNotFound, ProjectNotFound];

export const projects = RpcGroup.make(
  Rpc.make("list", { success: Schema.Array(ProjectSchema) }),
  Rpc.make("create", {
    error: Schema.Union([Forbidden, InvalidProject, KeyTaken]),
    payload: NewProjectSchema.fields,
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

export const members = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(MemberSchema),
  }),
  Rpc.make("listAll", {
    error: Forbidden,
    success: Schema.Array(MemberSchema),
  }),
  Rpc.make("add", {
    error: Schema.Union([
      AlreadyMember,
      Forbidden,
      ProjectNotFound,
      UserNotFound,
    ]),
    payload: MemberSchema,
    success: MemberSchema,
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

export const environments = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: projectRef,
    success: Schema.Array(EnvironmentSchema),
  }),
  Rpc.make("create", {
    error: Schema.Union([Forbidden, KeyTaken, NameTaken, ProjectNotFound]),
    payload: Struct.pick(EnvironmentSchema.fields, [
      "key",
      "name",
      "projectId",
    ]),
    success: EnvironmentSchema,
  }),
  Rpc.make("rename", {
    error: Schema.Union([Forbidden, NameTaken, ...environmentMissing]),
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
