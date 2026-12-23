import { Database } from "@louver/db/database";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import { EvlogLogger } from "evlog/effect";

/** `GET /health` returns 200 if the database answers in two seconds, and 503 if it does not. The log contains only failed checks. */
export const Health = HttpRouter.use((router) =>
  Effect.flatMap(Database, ({ $count, tables }) =>
    router.add(
      "GET",
      "/health",
      Effect.gen(function* () {
        const log = yield* EvlogLogger;

        return yield* $count(tables.projects).pipe(
          Effect.timeout("2 seconds"),
          Effect.match({
            onFailure: (error) => {
              log.error(error);

              return HttpServerResponse.empty({
                status: HttpStatus.fromLiteral("ServiceUnavailable"),
              });
            },
            onSuccess: () => {
              log.discard();

              return HttpServerResponse.empty({
                status: HttpStatus.fromLiteral("Ok"),
              });
            },
          })
        );
      })
    )
  )
);
