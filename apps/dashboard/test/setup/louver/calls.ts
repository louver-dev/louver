import { AppRpcs } from "@louver/rpc/app";
import type * as RpcGroup from "effect/rpc/RpcGroup";

/** The calls that the dashboard makes. */
export const dashboardCalls = AppRpcs.omit(
  "flags.existing",
  "flags.filterOptions",
  "flags.get",
  "flags.hits",
  "flags.overview",
  "flags.page",
  "segments.get",
  "segments.overview"
);

/** A handler for each call of these areas: `HandlersOf<"projects">` has `projects.list` and so on. */
export type HandlersOf<Area extends string> = {
  readonly [
    Tag in RpcGroup.Rpcs<typeof dashboardCalls>["_tag"] as Extract<
      Tag,
      `${Area}.${string}`
    >
  ]: RpcGroup.HandlerFrom<RpcGroup.Rpcs<typeof dashboardCalls>, Tag>;
};
