import { expectedUserHeader } from "@louver/contracts/user/expected-user";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";

import { jonas, kiosk } from "../kiosk.ts";

export type Mood =
  | "broken"
  | "busy"
  | "closed"
  | "deaf"
  | "down"
  | "fading"
  | "flagless"
  | "forgetful"
  | "gone"
  | "late"
  | "mute"
  | "silent"
  | "strange"
  | "taken"
  | "well";

/** How the server feels: `well`, `late` by ten seconds, `broken` with an error for every call, `busy` with too many attempts for every call about a session, `closed` when it refuses the project on the live connection and every other call gets lost, `deaf` with an error only for the live connection, `down` when a proxy answers every call with an error, `fading` when a call gets lost after ten seconds, `flagless` with an error only when a page loads all flags, `forgetful` when it does not know the session any more until the next sign-in, `mute` when it does what the next call says and the answer gets lost, `silent` when it never answers, `strange` with answers for one section of a page and for a save that make no sense, `taken` when Jonas has signed in from another tab, or `gone`. */
export const ServerMood = Context.Reference<Ref.Ref<Mood>>(
  "@louver/dashboard/test/setup/server-mood/ServerMood",
  { defaultValue: () => Ref.makeUnsafe<Mood>("well") }
);

/** A server of its own, which feels well at first. */
export const serverMood = Layer.effect(ServerMood, Ref.make<Mood>("well"));

const lost = (request: HttpClientRequest.HttpClientRequest) =>
  Effect.fail(
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({ request }),
    })
  );

const textOf = ({ body }: HttpClientRequest.HttpClientRequest) =>
  Predicate.isTagged(body, "Uint8Array")
    ? new TextDecoder().decode(body.body)
    : "";

const makesNoSense = (request: HttpClientRequest.HttpClientRequest) =>
  /"(?:assistants\.list|flags\.evaluate|flags\.history|flags\.saveConfig)"/u.test(
    textOf(request)
  );

const answered = (
  request: HttpClientRequest.HttpClientRequest,
  exit: string
) => {
  const [id = ""] = /(?<="id":)[^,]+/u.exec(textOf(request)) ?? [];

  return HttpClientResponse.fromWeb(
    request,
    new Response(`{"_tag":"Exit","requestId":${id},"exit":${exit}}\n`)
  );
};

const failure =
  '{"_tag":"Failure","cause":[{"_tag":"Die","defect":"The database is gone"}]}';

const refusalWith = (error: string) =>
  `{"_tag":"Failure","cause":[{"_tag":"Fail","error":${error}}]}`;

const refusal = refusalWith('{"_tag":"Unauthorized"}');

const noProject = refusalWith(
  `{"_tag":"ProjectNotFound","projectId":"${kiosk.id}"}`
);

const isPublic = (request: HttpClientRequest.HttpClientRequest) =>
  /"setup\.isDone"/u.test(textOf(request));

const namesSomebodyElse = (request: HttpClientRequest.HttpClientRequest) => {
  const named =
    request.headers[expectedUserHeader] ??
    new RegExp(`(?<="${expectedUserHeader}",")[^"]+`, "u").exec(
      textOf(request)
    )?.[0];

  return named !== undefined && named !== jonas.id;
};

const nonsense = '{"_tag":"Success","value":"strange"}';

interface Call {
  readonly mood: Ref.Ref<Mood>;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly response: Effect.Effect<
    HttpClientResponse.HttpClientResponse,
    HttpClientError.HttpClientError
  >;
}

const isLive = ({ url }: HttpClientRequest.HttpClientRequest) =>
  Str.includes("/live")(url);

const loadsAllFlags = (request: HttpClientRequest.HttpClientRequest) =>
  /"flags\.snapshot"/u.test(textOf(request)) &&
  /"part":"flags"/u.test(textOf(request));

const isAuth = ({ url }: HttpClientRequest.HttpClientRequest) =>
  Str.includes("/louver/auth/")(url);

const statusOnly = (
  request: HttpClientRequest.HttpClientRequest,
  status: "BadGateway" | "TooManyRequests" | "Unauthorized"
) =>
  Effect.succeed(
    HttpClientResponse.fromWeb(
      request,
      new Response(undefined, { status: HttpStatus.fromLiteral(status) })
    )
  );

const answers = {
  broken: ({ request }) =>
    Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response('{"_tag":"Defect","defect":"The database is gone"}\n')
      )
    ),
  busy: ({ request, response }) =>
    isAuth(request) ? statusOnly(request, "TooManyRequests") : response,
  closed: ({ request }) =>
    isLive(request)
      ? Effect.succeed(answered(request, noProject))
      : lost(request),
  deaf: ({ request, response }) =>
    isLive(request) ? Effect.succeed(answered(request, failure)) : response,
  down: ({ request }) => statusOnly(request, "BadGateway"),
  fading: ({ request }) => request.pipe(lost, Effect.delay("10 seconds")),
  flagless: ({ request, response }) =>
    loadsAllFlags(request)
      ? Effect.succeed(answered(request, failure))
      : response,
  forgetful: ({ mood, request, response }) => {
    if (Str.includes("/auth/sign-in")(request.url)) {
      return Effect.andThen(Ref.set(mood, "well"), response);
    }

    return isPublic(request)
      ? response
      : Effect.succeed(answered(request, refusal));
  },
  gone: ({ request }) => lost(request),
  late: ({ response }) => Effect.delay(response, "10 seconds"),
  mute: ({ mood, request, response }) =>
    isLive(request)
      ? response
      : Ref.set(mood, "well").pipe(
          Effect.andThen(response),
          Effect.andThen(lost(request))
        ),
  silent: () => Effect.never,
  strange: ({ request, response }) =>
    makesNoSense(request)
      ? Effect.succeed(answered(request, nonsense))
      : response,
  taken: ({ request, response }) => {
    if (!namesSomebodyElse(request)) {
      return response;
    }

    return isAuth(request)
      ? statusOnly(request, "Unauthorized")
      : Effect.succeed(answered(request, refusal));
  },
  well: ({ response }) => response,
} satisfies Record<Mood, (call: Call) => Call["response"]>;

/** Calls the server as it feels. */
export const moodyClient = Effect.gen(function* () {
  const calmClient = yield* HttpClient.HttpClient;
  const mood = yield* ServerMood;

  return HttpClient.transform(
    calmClient,
    Effect.fnUntraced(function* (response, request) {
      const now = yield* Ref.get(mood);

      return yield* answers[now]({ mood, request, response });
    })
  );
}).pipe(Layer.effect(HttpClient.HttpClient));
