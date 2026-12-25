import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";

export type Flags = readonly (typeof FlagOverviewSchema.Type)[];
