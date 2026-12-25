import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";

export type Mood = "broken" | "deaf" | "gone" | "late" | "well";

/** How the server feels: `well`, `late` by ten seconds, `broken` with an error for every call, `deaf` with an error only for the live connection, or `gone`. */
export const ServerMood = Context.Reference<Ref.Ref<Mood>>(
  "@louver/dashboard/test/setup/server-mood/ServerMood",
  { defaultValue: () => Ref.makeUnsafe<Mood>("well") }
);

/** A server of its own, which feels well at first. */
export const serverMood = Layer.effect(ServerMood, Ref.make<Mood>("well"));

const textOf = ({ body }: HttpClientRequest.HttpClientRequest) =>
  Predicate.isTagged(body, "Uint8Array")
    ? new TextDecoder().decode(body.body)
    : "";

const failed = (request: HttpClientRequest.HttpClientRequest) => {
  const [id = ""] = /(?<="id":)[^,]+/u.exec(textOf(request)) ?? [];

  return HttpClientResponse.fromWeb(
    request,
    new Response(
      `{"_tag":"Exit","requestId":${id},"exit":{"_tag":"Failure","cause":[{"_tag":"Die","defect":"The database is gone"}]}}\n`
    )
  );
};

/** Calls the server as it feels. */
export const moodyClient = Effect.gen(function* () {
  const mood = yield* ServerMood;

  return HttpClient.transform(
    yield* HttpClient.HttpClient,
    Effect.fnUntraced(function* (response, request) {
      const now = yield* Ref.get(mood);

      if (now === "gone") {
        return yield* new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request }),
        });
      }

      if (now === "broken") {
        return HttpClientResponse.fromWeb(
          request,
          new Response('{"_tag":"Defect","defect":"The database is gone"}\n')
        );
      }

      if (now === "deaf" && Str.includes("/live")(request.url)) {
        return failed(request);
      }

      return yield* now === "late"
        ? Effect.delay(response, "10 seconds")
        : response;
    })
  );
}).pipe(Layer.effect(HttpClient.HttpClient));
