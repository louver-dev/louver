import { Schema } from "effect";

const UuidSchema = Schema.String.check(Schema.isUUID(7), Schema.isLowercased());

export const ProjectIdSchema = UuidSchema.pipe(Schema.brand("ProjectId"));

export type ProjectId = typeof ProjectIdSchema.Type;

export const EnvironmentIdSchema = UuidSchema.pipe(
  Schema.brand("EnvironmentId")
);

export type EnvironmentId = typeof EnvironmentIdSchema.Type;

export const FlagIdSchema = UuidSchema.pipe(Schema.brand("FlagId"));

export type FlagId = typeof FlagIdSchema.Type;

export const SdkKeyIdSchema = UuidSchema.pipe(Schema.brand("SdkKeyId"));

export type SdkKeyId = typeof SdkKeyIdSchema.Type;
