import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpServer from "effect/ai/McpServer";
import type * as Config from "effect/Config";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import type * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import type * as Redacted from "effect/Redacted";

import { auditLogTools } from "#mcp/tools/audit-log.ts";
import { configTools } from "#mcp/tools/configs.ts";
import { flagTools } from "#mcp/tools/flags.ts";
import { listFlagsTools } from "#mcp/tools/list-flags.ts";
import type { MembersOf } from "#mcp/tools/members.ts";
import { memberTools } from "#mcp/tools/members.ts";
import { projectTools } from "#mcp/tools/projects.ts";
import { segmentTools } from "#mcp/tools/segments.ts";
import manifest from "#package.json" with { type: "json" };

import type { Authenticate } from "./current-caller.ts";
import { asCaller, requireCaller } from "./current-caller.ts";
import { ownerOfToken } from "./token.ts";

export type { Caller } from "./current-caller.ts";

export type { InvalidToken } from "./token.ts";

export type { Member } from "#mcp/tools/members.ts";

const defaultPath = "/louver/mcp";

const instructions = `Louver manages feature flags. A project has flags and environments, such as "production" and "staging". A flag has the same variants in all environments, but each environment has its own configuration: on or off, targets, rules and a fallthrough.

Tools take keys, not ids or names. Call list_projects first to find the keys of projects and environments, then list_flags to find the key of a flag, or get_flag if you know it. In a project with many flags, list_flags shows them in pages, so use its search.

To turn a flag on or off, use turn_flag. To change who gets which variant, read the configuration with get_flag, change it and save all of it with save_flag_config. To find out why a user gets a variant, call explain_flag. To find out who changed something, call audit_log, for one flag with its key as flag. To find flags that nobody configured for a long time, compare the days in list_flags.

A segment is a group of users that many flags can use. Create it with create_segment, fill it with save_segment, and use its key in the rules of a flag.

Changes reach running apps within seconds.`;

/**
 * An MCP server that lets an AI assistant manage feature flags, with the rights of its user. Add it to the `HttpRouter` of your app.
 *
 * @returns A layer that adds the endpoint to the router.
 * @stability unstable
 */
export const layer = <R = never>({
  authenticate,
  membersOf,
  path = defaultPath,
  resourceMetadataUrl,
}: {
  /** Finds the user who sent a request. Louver calls it for every request. Return `Option.none()` to refuse the request with the status 401. */
  readonly authenticate: Authenticate<R>;
  /** Finds the users who can see a project, so the assistant can tell its user whom to ask. Louver calls it only for projects that the user can see. Without it, the assistant has no tool `list_members`. */
  readonly membersOf?: MembersOf;
  /** The path of the endpoint. Defaults to `/louver/mcp`. */
  readonly path?: HttpRouter.PathInput;
  /** The address of the OAuth protected resource metadata (RFC 9728) for this endpoint. Louver sends it with the status 401, so an assistant finds out where its user can sign in. */
  readonly resourceMetadataUrl?: string;
}) =>
  Layer.empty.pipe(
    Layer.provide(
      McpServer.layerHttp({
        instructions,
        path,
        allowSubscriptions: false,
        name: "louver",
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
          membersOf === undefined ? Layer.empty : memberTools(membersOf)
        ).pipe(Layer.provide(asCaller)),
        version: manifest.version,
      }).pipe(Layer.fresh, Layer.orDie)
    ),
    Layer.provide(requireCaller(authenticate, resourceMetadataUrl))
  );

/**
 * An MCP server for one token. Whoever has the token can do everything.
 *
 * @returns A layer that adds the endpoint to the router.
 * @stability unstable
 */
export const layerToken = ({
  token,
  path = defaultPath,
  user = "assistant",
}: {
  /** The secret token, for example `Config.Redacted("LOUVER_MCP_TOKEN")`. It needs at least 32 characters and no spaces. */
  readonly token: Config.Config<Redacted.Redacted>;
  /** The path of the endpoint. Defaults to `/louver/mcp`. */
  readonly path?: HttpRouter.PathInput;
  /** The name that appears in the history of a flag. Defaults to `assistant`. */
  readonly user?: string;
}) =>
  token.pipe(
    Effect.flatMap((secret) => ownerOfToken(secret, user)),
    Effect.map((authenticate) => layer({ authenticate, path })),
    Layer.unwrap,
    Layer.provide(Digest.layerWebCrypto)
  );
