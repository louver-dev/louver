import { AppRpcs } from "@louver/rpc/app";
import type * as RpcGroup from "effect/rpc/RpcGroup";

/** The calls that the dashboard makes. */
export const dashboardCalls = AppRpcs.omit(
  "contextKeys.delete",
  "contextKeys.search",
  "flags.get",
  "segments.get"
);

/** A handler for each call of these areas: `HandlersOf<"projects">` has `projects.page` and so on. */
export type HandlersOf<Area extends string> = {
  readonly [
    Tag in RpcGroup.Rpcs<typeof dashboardCalls>["_tag"] as Extract<
      Tag,
      `${Area}.${string}`
    >
  ]: RpcGroup.HandlerFrom<RpcGroup.Rpcs<typeof dashboardCalls>, Tag>;
};
