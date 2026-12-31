import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpServer from "effect/ai/McpServer";
import * as Layer from "effect/Layer";

import { auditLogTools } from "#mcp/tools/audit-log.ts";
import { configTools } from "#mcp/tools/configs.ts";
import { flagTools } from "#mcp/tools/flags.ts";
import { listFlagsTools } from "#mcp/tools/list-flags.ts";
import type { MembersOf } from "#mcp/tools/members.ts";
import { memberTools } from "#mcp/tools/members.ts";
import { projectTools } from "#mcp/tools/projects.ts";
import { segmentTools } from "#mcp/tools/segments.ts";

import type { Authenticate } from "./current-caller.ts";
import { asCaller, requireCaller } from "./current-caller.ts";

const instructions = `Louver manages feature flags. A project has flags and environments, such as "production" and "staging". A flag has the same variants in all environments, but each environment has its own configuration: on or off, targets, rules and a fallthrough.

Tools take keys, not ids or names. Call list_projects first to find the keys of projects and environments, then list_flags to find the key of a flag, or get_flag if you know it. In a project with many flags, list_flags shows them in pages, so use its search.

To turn a flag on or off, use turn_flag. To change who gets which variant, read the configuration with get_flag, change it and save all of it with save_flag_config. To find out why a user gets a variant, call explain_flag. To find out who changed something, call audit_log, for one flag with its key as flag. To find flags that nobody configured for a long time, compare the days in list_flags.

A segment is a group of users that many flags can use. Create it with create_segment, fill it with save_segment, and use its key in the rules of a flag.

Changes reach running apps within seconds.`;

/** The MCP server at `/louver/mcp`. It lets an AI assistant manage feature flags, with the rights of its user. */
export const layer = ({
  authenticate,
  membersOf,
  resourceMetadataUrl,
}: {
  /** Finds the user who sent a request. It runs for every request. `Option.none()` refuses the request with the status 401. */
  readonly authenticate: Authenticate;
  /** Finds the users who can see a project, so the assistant can tell its user whom to ask. It runs only for projects that the user can see. */
  readonly membersOf: MembersOf;
  /** The address of the OAuth protected resource metadata (RFC 9728) for this endpoint. The status 401 names it, so an assistant finds out where its user can sign in. */
  readonly resourceMetadataUrl: string;
}) =>
  McpServer.layerHttp({
    instructions,
    allowSubscriptions: false,
    name: "louver",
    path: "/louver/mcp",
    protocols: [
      McpProtocol.v2026_07_28,
      McpProtocol.v2025_11_25,
      McpProtocol.v2025_06_18,
      McpProtocol.v2025_03_26,
    ],
    registrations: Layer.mergeAll(
      projectTools,
      listFlagsTools,
      flagTools,
      configTools,
      segmentTools,
      auditLogTools,
      memberTools(membersOf)
    ).pipe(Layer.provide(asCaller)),
    version: "0.0.0",
  }).pipe(
    Layer.orDie,
    Layer.provide(requireCaller(authenticate, resourceMetadataUrl))
  );
