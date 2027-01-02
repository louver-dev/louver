import type { TooManyAttributes } from "@louver/contracts/sdk/contexts";
import { DescribedContextsSchema } from "@louver/contracts/sdk/contexts";
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

const unreadable =
  "Louver cannot read the description of your users. An attribute is `text`, `number`, `boolean`, or a list of texts. The name of a kind, such as `user`, has up to 128 letters, digits, dots, underscores and hyphens, and starts with a letter or a digit. An attribute has another name than `key`, a list has at least one text, and each name and text has up to 256 characters";

const late =
  "Louver did not get the whole description of your users in 10 seconds. It tries again with the next connection";

const tooMany =
  "The project has too many attributes and values, so Louver did not store the new ones of this app. Describe an attribute with many values as `text`. You can delete old attributes in the settings of the project, and Louver deletes what no app sent for 30 days";

const failed =
  "Louver could not store the description of your users. It tries again with the next connection, or in a day";

const decode = Schema.decodeUnknownEffect(
  Schema.fromJsonString(DescribedContextsSchema)
);

/**
 * Stores what an app says about its users in the body of a request, and again each day while the connection is open, so that Louver does not forget it.
 *
 * It reads the body at once, and stores it when the stream runs. It never fails, because the app needs its flags also if the description is wrong. If the body is late, it goes on without it, but reads on until the request ends: on Node, to stop would close the connection.
 *
 * @returns What to tell the developer of the app.
 */
export const describedIn = (
  { text }: Pick<HttpServerRequest.HttpServerRequest, "text">,
  store: (
    contexts: typeof DescribedContextsSchema.Type
  ) => Effect.Effect<void, TooManyAttributes>
) =>
  text.pipe(
    Effect.provideService(HttpServerRequest.MaxBodySize, ByteSize.mebibytes(1)),
    Effect.flatMap(decode),
    Effect.mapError(() => unreadable),
    Effect.forkScoped,
    Effect.flatMap((reading) =>
      Fiber.join(reading).pipe(
        Effect.timeoutOrElse({
          duration: "10 seconds",
          orElse: () => Effect.fail(late),
        })
      )
    ),
    Effect.match({
      onFailure: (problem) => Stream.succeed(problem),
      onSuccess: (contexts) =>
        store(contexts).pipe(
          Effect.as([]),
          Effect.catchTag("TooManyAttributes", () => Effect.succeed([tooMany])),
          Effect.tapDefect((defect) =>
            Effect.logError(
              "Louver could not store what an app says about its users",
              defect
            )
          ),
          Effect.catchDefect(() => Effect.succeed([failed])),
          (stored) =>
            Stream.fromEffectSchedule(stored, Schedule.spaced("1 day")),
          Stream.flattenIterable
        ),
    })
  );
