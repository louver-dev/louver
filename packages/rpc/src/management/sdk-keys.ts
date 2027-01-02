import { RowCountSchema, SameSchema } from "@louver/contracts/list/answer";
import {
  SdkKeysPageSchema,
  SdkKeysQuestionSchema,
} from "@louver/contracts/list/sdk-keys/answer";
import { NewNameSchema } from "@louver/contracts/new-text";
import { Forbidden } from "@louver/contracts/project/access";
import {
  EnvironmentNotFound,
  EnvironmentRefSchema,
} from "@louver/contracts/project/environment";
import { ProjectNotFound } from "@louver/contracts/project/project";
import {
  SdkKeyNotFound,
  SdkKeyRefSchema,
  SdkKeySchema,
} from "@louver/contracts/sdk/key";
import { SdkSecretSchema } from "@louver/contracts/sdk/secret";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

const environmentMissing = [EnvironmentNotFound, ProjectNotFound];

export const sdkKeys = RpcGroup.make(
  Rpc.make("page", {
    error: Schema.Union(environmentMissing),
    payload: {
      ...SdkKeysQuestionSchema.fields,
      known: Schema.optionalKey(SdkKeysPageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([SdkKeysPageSchema, SameSchema]),
  }),
  Rpc.make("create", {
    error: Schema.Union([Forbidden, ...environmentMissing]),
    payload: {
      ...EnvironmentRefSchema.fields,
      kind: SdkKeySchema.fields.kind,
      name: NewNameSchema,
    },
    success: Schema.Struct({ key: SdkKeySchema, secret: SdkSecretSchema }),
  }),
  Rpc.make("delete", {
    error: Schema.Union([Forbidden, SdkKeyNotFound, ...environmentMissing]),
    payload: SdkKeyRefSchema,
  })
).prefix("sdkKeys.");
