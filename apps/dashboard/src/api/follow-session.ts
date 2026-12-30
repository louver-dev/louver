import { ProjectNotFound } from "@louver/contracts/project/project";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as RpcClient from "effect/rpc/RpcClient";
import type * as RpcMessage from "effect/rpc/RpcMessage";
import * as Schema from "effect/Schema";

import { Refusal, SessionNews } from "./session-news.ts";
import { ShownUser, headersFor } from "./shown-user.ts";

const refusalOf = Schema.decodeUnknownOption(
  Schema.Union([ProjectNotFound, Unauthorized])
);

const newsOf = Match.typeTags<ProjectNotFound | Unauthorized>()({
  ProjectNotFound: ({ projectId }) => Refusal.Project({ projectId }),
  Unauthorized: () => Refusal.Session(),
});

const refusalsIn = (response: RpcMessage.FromServerEncoded) =>
  Predicate.isTagged(response, "Exit") &&
  Predicate.isTagged(response.exit, "Failure")
    ? Arr.getSomes(
        Arr.map(response.exit.cause, (reason) =>
          Predicate.isTagged(reason, "Fail")
            ? Option.map(refusalOf(reason.error), newsOf)
            : Option.none()
        )
      )
    : [];

/**
 * Names the `ShownUser` with each call, and reports to `SessionNews` when the server refuses a call,
 * also one that has sent something before. Only `users.current` is different: it asks who is signed
 * in, so it names nobody, and the caller learns from the answer that the session is over.
 */
export const FollowSession = Effect.gen(function* () {
  const protocol = yield* RpcClient.Protocol;
  const { report } = yield* SessionNews;
  const shownUser = yield* ShownUser;
  const questions = new Set<string>();

  return RpcClient.Protocol.of({
    ...protocol,
    run: (clientId, receive) =>
      protocol.run(clientId, (response) => {
        const isAnswer =
          Predicate.isTagged(response, "Exit") &&
          questions.delete(`${response.requestId}`);

        return Effect.forEach(isAnswer ? [] : refusalsIn(response), report, {
          concurrency: 1,
          discard: true,
        }).pipe(Effect.andThen(receive(response)));
      }),
    send: Effect.fnUntraced(function* (clientId, request, transferables) {
      if (!Predicate.isTagged(request, "Request")) {
        return yield* protocol.send(clientId, request, transferables);
      }

      if (request.tag === "users.current") {
        questions.add(`${request.id}`);

        return yield* protocol.send(clientId, request, transferables);
      }

      const user = yield* Ref.get(shownUser);

      return yield* protocol.send(
        clientId,
        { ...request, headers: [...request.headers, ...headersFor(user)] },
        transferables
      );
    }),
  });
}).pipe(Layer.effect(RpcClient.Protocol), Layer.fresh);
