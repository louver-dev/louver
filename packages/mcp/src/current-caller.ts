import type { ProjectRoles } from "@louver/server/access";
import { Access } from "@louver/server/access";
import { Actor } from "@louver/server/actor";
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

export interface Caller {
  /** The id of the user. It appears in the audit log and in the history of a flag. */
  readonly id: string;
  /** The role of the user in each project, or `"everything"` for an owner. It runs for each check, so it sees new roles at once. */
  readonly roles: Effect.Effect<"everything" | ProjectRoles>;
}

/** Finds the user who sent a request from its headers. */
export type Authenticate = (
  headers: Headers.Headers
) => Effect.Effect<Option.Option<Caller>>;

class CurrentCaller extends Context.Service<CurrentCaller, Caller>()(
  "@louver/mcp/current-caller/CurrentCaller"
) {}

/** Answers a request only if `authenticate` finds its user. The refusal names `resourceMetadataUrl`, which tells an assistant where its user can sign in. */
export const requireCaller = (
  authenticate: Authenticate,
  resourceMetadataUrl: string
) => {
  const refusal = HttpServerResponse.empty({
    headers: {
      "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl}"`,
    },
    status: HttpStatus.fromLiteral("Unauthorized"),
  });

  return HttpRouter.middleware<{ provides: CurrentCaller }>()((response) =>
    Effect.gen(function* () {
      const { headers } = yield* HttpServerRequest.HttpServerRequest;
      const caller = yield* authenticate(headers);

      return Option.isNone(caller)
        ? refusal
        : yield* Effect.provideService(response, CurrentCaller, caller.value);
    })
  ).layer;
};

const isRefused = Schema.is(Schema.Struct({ isError: Schema.Literal(true) }));

/** Runs each tool with the id and the roles of the user who sent the request, and logs its name and its outcome. */
export const asCaller = McpServer.middleware((tool, { target }) =>
  Effect.flatMap(CurrentCaller, ({ id, roles }) =>
    tool.pipe(
      Effect.provideService(Actor, id),
      Effect.provideService(Access, { roles })
    )
  ).pipe(
    Effect.tap((result) =>
      Effect.logInfo(
        `The assistant called ${target}: ${isRefused(result) ? "refused" : "success"}`
      )
    )
  )
).layer;
