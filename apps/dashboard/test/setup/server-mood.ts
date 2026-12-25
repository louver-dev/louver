import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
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

      const isLive = Str.includes("/live")(request.url);

      if (now === "broken" || (now === "deaf" && isLive)) {
        return HttpClientResponse.fromWeb(
          request,
          new Response('{"_tag":"Defect","defect":"The database is gone"}\n')
        );
      }

      return yield* now === "late"
        ? Effect.delay(response, "10 seconds")
        : response;
    })
  );
}).pipe(Layer.effect(HttpClient.HttpClient));
