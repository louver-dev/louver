import { ProjectFlagSchema } from "@louver/contracts/project-flag";
import { Schema, Struct } from "effect";

import { Version } from "#mcp/versions.ts";

export const project = Schema.String.annotate({
  description: 'The key of the project, for example "shop".',
});

export const environment = Schema.String.annotate({
  description: 'The key of the environment, for example "production".',
});

export const flag = Schema.String.annotate({
  description: 'The key of the flag, for example "new-checkout".',
});

export const FlagDetails = Schema.Struct({
  ...Struct.pick(ProjectFlagSchema.fields, [
    "key",
    "name",
    "description",
    "clientSide",
    "variants",
    "defaultVariants",
  ]),
  version: Version,
});
