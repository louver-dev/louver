import { expectedUserHeader } from "@louver/contracts/user/expected-user";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";

import { jonas, kiosk } from "#test/setup/kiosk.ts";

export type Mood =
  | "barred"
  | "behind"
  | "broken"
  | "busy"
  | "closed"
  | "deaf"
  | "down"
  | "faceless"
  | "fading"
  | "failing"
  | "flagless"
  | "forgetful"
  | "full"
  | "gone"
  | "hesitant"
  | "keyless"
  | "lagging"
  | "late"
  | "listless"
  | "mumbling"
  | "mute"
  | "nameless"
  | "placeless"
  | "pondering"
  | "roleless"
  | "searchless"
  | "silent"
  | "speechless"
  | "strange"
  | "taken"
  | "well";

/** The ID of every request to a `broken` server. */
export const brokenRequestId = "01a2d1c9-3cb4-770d-b81c-2524713784b0";

/** How the server feels: `barred` when it refuses the project only on the live connection, `well`, `late` by ten seconds, `behind` when it saves or deletes something at once and answers ten seconds later, `broken` with an error for every call, `busy` with too many attempts for every call about a session, `closed` when it refuses every call for the project and every other call gets lost, `deaf` with an error only for the live connection, `down` when a proxy answers every call with an error, `faceless` with an error only when a page asks who is signed in, `fading` when a call gets lost after ten seconds, `failing` like `mute`, and `gone` after that, `flagless` with an error only when a page loads its flags, `forgetful` when it does not know the session any more until the next sign-in, `full` when every call sends more than it takes, `hesitant` when only the answer about one project by its key takes ten seconds, `keyless` with an error only for that question, `lagging` when it reads a part of the projects at once and answers ten seconds later, `listless` with an error only when a page asks for a part of the projects, `mumbling` like `mute`, but the answer gets lost after ten seconds, `mute` when it does what the next call says and the answer gets lost, `nameless` with an error only when a page asks for the segments in rules, `placeless` with an error only when a page loads the environments, `pondering` when only the flags that use a segment take ten seconds, `roleless` with an error only when a page asks for the own role in a project, `searchless` with an error only when a page looks for people, `silent` when it never answers, `speechless` like `mute`, and `flagless` after that, `strange` with answers for one section of a page and for a save that make no sense, `taken` when Jonas has signed in from another tab, or `gone`. */
export const ServerMood = Context.Reference<Ref.Ref<Mood>>(
  "@louver/dashboard/test/setup/server-mood/ServerMood",
  { defaultValue: () => Ref.makeUnsafe<Mood>("well") }
);

/** The names of all calls to the server, the first one first. */
export const ServerCalls = Context.Reference<Ref.Ref<readonly string[]>>(
  "@louver/dashboard/test/setup/server-mood/ServerCalls",
  { defaultValue: () => Ref.makeUnsafe<readonly string[]>([]) }
);

/** What each request to the server sends, as text, the first one first. */
export const ServerRequests = Context.Reference<Ref.Ref<readonly string[]>>(
  "@louver/dashboard/test/setup/server-mood/ServerRequests",
  { defaultValue: () => Ref.makeUnsafe<readonly string[]>([]) }
);

/** A server of its own, which feels well at first. */
export const serverMood = Layer.mergeAll(
  Layer.effect(ServerMood, Ref.make<Mood>("well")),
  Layer.effect(ServerCalls, Ref.make<readonly string[]>([])),
  Layer.effect(ServerRequests, Ref.make<readonly string[]>([]))
);

/** Loses a request on its way. */
export const lost = (request: HttpClientRequest.HttpClientRequest) =>
  Effect.fail(
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({ request }),
    })
  );

/** What a request sends. */
export const textOf = ({ body }: HttpClientRequest.HttpClientRequest) =>
  Predicate.isTagged(body, "Uint8Array")
    ? new TextDecoder().decode(body.body)
    : "";

const makesNoSense = (request: HttpClientRequest.HttpClientRequest) =>
  /"(?:assistants\.page|flags\.evaluate|flags\.history|flags\.saveConfig)"/u.test(
    textOf(request)
  );

const callOf = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(
    textOf,
    Str.match(/(?<="tag":")[^"]+/u),
    Option.match({ onNone: () => request.url, onSome: ([tag]) => tag })
  );

const isSave = (request: HttpClientRequest.HttpClientRequest) =>
  /\.(?:delete|limit|rename|saveConfig|update)$/u.test(callOf(request));

/** The answer to a call, whose `exit` is JSON. */
export const answered = (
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

const asksForKiosk = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(textOf, Str.includes(`"projectId":"${kiosk.id}"`));

const loadsFlags = (request: HttpClientRequest.HttpClientRequest) =>
  /"(?:flags\.(?:byKey|page)|segments\.uses)"/u.test(textOf(request));

const loadsEnvironments = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(textOf, Str.includes('"environments.list"'));

const asksForUses = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(textOf, Str.includes('"segments.uses"'));

const asksForNames = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(textOf, Str.includes('"segments.byKeys"'));

const asksForRole = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(textOf, Str.includes('"members.ownRole"'));

const asksByKey = (request: HttpClientRequest.HttpClientRequest) =>
  callOf(request) === "projects.byKey";

const isAuth = ({ url }: HttpClientRequest.HttpClientRequest) =>
  Str.includes("/louver/auth/")(url);

const statusOnly = (
  request: HttpClientRequest.HttpClientRequest,
  status: Parameters<typeof HttpStatus.fromLiteral>[0]
) =>
  Effect.succeed(
    HttpClientResponse.fromWeb(
      request,
      new Response(undefined, { status: HttpStatus.fromLiteral(status) })
    )
  );

const aWhile = "10 seconds";

const loseLater = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(lost, Effect.delay(aWhile));

const loseAnswer =
  (next: Mood, lose = lost) =>
  ({ mood, request, response }: Call) =>
    isLive(request)
      ? response
      : Ref.set(mood, next).pipe(
          Effect.andThen(response),
          Effect.andThen(lose(request))
        );

const failsFor =
  (call: string) =>
  ({ request, response }: Call) =>
    callOf(request) === call
      ? Effect.succeed(answered(request, failure))
      : response;

const answers = {
  barred: ({ request, response }) =>
    isLive(request) ? Effect.succeed(answered(request, noProject)) : response,
  behind: ({ request, response }) =>
    isSave(request)
      ? Effect.tap(response, () => Effect.sleep(aWhile))
      : response,
  broken: ({ request }) =>
    Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response('{"_tag":"Defect","defect":"The database is gone"}\n', {
          headers: { "x-request-id": brokenRequestId },
        })
      )
    ),
  busy: ({ request, response }) =>
    isAuth(request) ? statusOnly(request, "TooManyRequests") : response,
  closed: ({ request }) =>
    asksForKiosk(request)
      ? Effect.succeed(answered(request, noProject))
      : lost(request),
  deaf: ({ request, response }) =>
    isLive(request) ? Effect.succeed(answered(request, failure)) : response,
  down: ({ request }) => statusOnly(request, "BadGateway"),
  failing: loseAnswer("gone"),
  faceless: failsFor("users.current"),
  fading: ({ request }) => loseLater(request),
  flagless: ({ request, response }) =>
    loadsFlags(request) ? Effect.succeed(answered(request, failure)) : response,
  forgetful: ({ mood, request, response }) => {
    if (Str.includes("/auth/sign-in")(request.url)) {
      return Effect.andThen(Ref.set(mood, "well"), response);
    }

    return isPublic(request)
      ? response
      : Effect.succeed(answered(request, refusal));
  },
  full: ({ request, response }) =>
    isLive(request) ? response : statusOnly(request, "PayloadTooLarge"),
  gone: ({ request }) => lost(request),
  hesitant: ({ request, response }) =>
    asksByKey(request) ? Effect.delay(response, aWhile) : response,
  keyless: failsFor("projects.byKey"),
  lagging: ({ request, response }) =>
    callOf(request) === "projects.page"
      ? Effect.tap(response, () => Effect.sleep(aWhile))
      : response,
  late: ({ response }) => Effect.delay(response, aWhile),
  listless: failsFor("projects.page"),
  mumbling: loseAnswer("well", loseLater),
  mute: loseAnswer("well"),
  nameless: ({ request, response }) =>
    asksForNames(request)
      ? Effect.succeed(answered(request, failure))
      : response,
  placeless: ({ request, response }) =>
    loadsEnvironments(request)
      ? Effect.succeed(answered(request, failure))
      : response,
  pondering: ({ request, response }) =>
    asksForUses(request) ? Effect.delay(response, aWhile) : response,
  roleless: ({ request, response }) =>
    asksForRole(request)
      ? Effect.succeed(answered(request, failure))
      : response,
  searchless: failsFor("users.find"),
  silent: () => Effect.never,
  speechless: loseAnswer("flagless"),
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
  const calls = yield* ServerCalls;
  const requests = yield* ServerRequests;

  return HttpClient.transform(
    calmClient,
    Effect.fnUntraced(function* (response, request) {
      const now = yield* Ref.get(mood);

      yield* Ref.update(calls, Arr.append(callOf(request)));

      yield* Ref.update(requests, Arr.append(textOf(request)));

      return yield* answers[now]({ mood, request, response });
    })
  );
}).pipe(Layer.effect(HttpClient.HttpClient));
