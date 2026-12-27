import type { Roles } from "@louver/effect/management";
import { actAs } from "@louver/effect/management";
import * as McpServer from "effect/ai/McpServer";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as Headers from "effect/http/Headers";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/** The user who sent a request. */
export interface Caller {
  /** The id of the user. It appears in the audit log and in the history of a flag. */
  readonly id: string;
  /** The role of the user in each project, or `"everything"` for an owner. If you pass an effect, Louver runs it for each check, so it sees new roles at once. */
  readonly roles: Effect.Effect<Roles> | Roles;
}

/**
 * Finds the user who sent a request from its headers.
 *
 * @typeParam R - The services that the function needs.
 * @stability unstable
 */
export type Authenticate<R> = (
  headers: Headers.Headers
) => Effect.Effect<Option.Option<Caller>, never, R>;

class CurrentCaller extends Context.Service<CurrentCaller, Caller>()(
  "@louver/mcp/current-caller/CurrentCaller"
) {}

const refuse = (resourceMetadataUrl: string | undefined) =>
  HttpServerResponse.empty({
    headers: {
      "www-authenticate":
        resourceMetadataUrl === undefined
          ? "Bearer"
          : `Bearer resource_metadata="${resourceMetadataUrl}"`,
    },
    status: HttpStatus.fromLiteral("Unauthorized"),
  });

/**
 * Answers a request only if `authenticate` finds its user.
 *
 * @param authenticate - Finds the user who sent the request.
 * @param resourceMetadataUrl - Tells an assistant where its user can sign in.
 * @returns A layer for the router of the endpoint.
 * @stability unstable
 */
export const requireCaller = <R>(
  authenticate: Authenticate<R>,
  resourceMetadataUrl: string | undefined
) =>
  HttpRouter.middleware<{ provides: CurrentCaller }>()(
    Effect.gen(function* () {
      const context = yield* Effect.context<R>();

      const callerOf = (headers: Headers.Headers) =>
        Effect.updateContext(
          authenticate(headers),
          (request: Context.Context<never>) => Context.merge(context, request)
        );

      return (response) =>
        Effect.gen(function* () {
          const { headers } = yield* HttpServerRequest.HttpServerRequest;
          const caller = yield* callerOf(headers);

          return Option.isNone(caller)
            ? refuse(resourceMetadataUrl)
            : yield* Effect.provideService(
                response,
                CurrentCaller,
                caller.value
              );
        });
    })
  ).layer;

const isRefused = Schema.is(Schema.Struct({ isError: Schema.Literal(true) }));

/**
 * Runs each tool with the id and the roles of the user who sent the request, and logs its name and its outcome.
 *
 * @stability unstable
 */
export const asCaller = McpServer.middleware((tool, { target }) =>
  Effect.flatMap(CurrentCaller, (caller) => actAs(caller)(tool)).pipe(
    Effect.tap((result) =>
      Effect.logInfo(
        `The assistant called ${target}: ${isRefused(result) ? "refused" : "success"}`
      )
    )
  )
).layer;
