import * as Schema from "effect/Schema";

import { UuidSchema } from "#contracts/internal/uuid.ts";

export const ProjectIdSchema = UuidSchema.pipe(Schema.brand("ProjectId"));

export type ProjectId = typeof ProjectIdSchema.Type;

export const EnvironmentIdSchema = UuidSchema.pipe(
  Schema.brand("EnvironmentId")
);

export type EnvironmentId = typeof EnvironmentIdSchema.Type;

export const FlagIdSchema = UuidSchema.pipe(Schema.brand("FlagId"));

export const SdkKeyIdSchema = UuidSchema.pipe(Schema.brand("SdkKeyId"));
