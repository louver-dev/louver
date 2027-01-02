import { ProjectIdSchema } from "@louver/contracts/id";
import { RowCountSchema, SamePageSchema } from "@louver/contracts/list/answer";
import {
  AttributesPageSchema,
  AttributesQuestionSchema,
} from "@louver/contracts/list/attributes/answer";
import { Forbidden } from "@louver/contracts/project/access";
import { ProjectNotFound } from "@louver/contracts/project/project";
import {
  AttributeDescriptionSchema,
  AttributeRefSchema,
  TooManyAttributes,
} from "@louver/contracts/sdk/contexts";
import { KnownAttributesSchema } from "@louver/contracts/sdk/known-attributes";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

const attribute = {
  ...AttributeRefSchema.fields,
  projectId: ProjectIdSchema,
};

export const attributes = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: { projectId: ProjectIdSchema },
    success: KnownAttributesSchema,
  }),
  Rpc.make("page", {
    error: ProjectNotFound,
    payload: {
      ...AttributesQuestionSchema.fields,
      known: Schema.optionalKey(AttributesPageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([AttributesPageSchema, SamePageSchema]),
  }),
  Rpc.make("enter", {
    error: Schema.Union([Forbidden, ProjectNotFound, TooManyAttributes]),
    payload: { ...attribute, description: AttributeDescriptionSchema },
  }),
  Rpc.make("delete", {
    error: Schema.Union([Forbidden, ProjectNotFound]),
    payload: attribute,
  })
).prefix("attributes.");
