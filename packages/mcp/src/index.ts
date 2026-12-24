import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpServer from "effect/ai/McpServer";
import type * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";

import manifest from "#package.json" with { type: "json" };

import type { Authenticate } from "./current-caller.ts";
import { asCaller, requireCaller } from "./current-caller.ts";
import { configTools } from "./tools/configs.ts";
import { flagTools } from "./tools/flags.ts";
import { projectTools } from "./tools/projects.ts";

export type { Caller } from "./current-caller.ts";

const instructions = `Louver manages feature flags. A project has flags and environments, such as "production" and "staging". A flag has the same variants in all environments, but each environment has its own configuration: on or off, targets, rules and a fallthrough.

Tools take keys, not ids or names. Call list_projects first to find the keys of projects and environments, then list_flags or get_flag.

To turn a flag on or off, use turn_flag. To change who gets which variant, read the configuration with get_flag, change it and save all of it with save_flag_config. Changes reach running apps within seconds.`;

/**
 * An MCP server that lets an AI assistant manage feature flags. Add it to the `HttpRouter` of your app.
 *
 * @returns A layer that adds the endpoint to the router.
 * @stability unstable
 */
export const layer = <R = never>({
  authenticate,
  path = "/louver/mcp",
  resourceMetadataUrl,
}: {
  /** Finds the user who sent a request. Louver calls it for every request. Return `Option.none()` to refuse the request with the status 401. */
  readonly authenticate: Authenticate<R>;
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
          flagTools,
          configTools
        ).pipe(Layer.provide(asCaller)),
        version: manifest.version,
      }).pipe(Layer.fresh, Layer.orDie)
    ),
    Layer.provide(requireCaller(authenticate, resourceMetadataUrl))
  );
