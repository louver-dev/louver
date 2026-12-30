import { ProjectFlagSchema } from "@louver/contracts/flag/flag";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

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

export const segment = Schema.String.annotate({
  description: 'The key of the segment, for example "beta-testers".',
});

export const before = Schema.optionalKey(
  Schema.Natural.annotate({
    description:
      "Returns only revisions lower than this one. To get older entries, pass the lowest revision that you have. If that is above 1, there are older entries, even if the list is short.",
  })
);

export const FlagDetails = Schema.Struct({
  ...Struct.pick(ProjectFlagSchema.fields, [
    "key",
    "name",
    "description",
    "tags",
    "maintainerId",
    "clientSide",
    "variants",
    "defaultVariants",
  ]),
  version: Version,
});
