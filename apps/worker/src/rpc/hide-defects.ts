import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as RpcMessage from "effect/rpc/RpcMessage";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Schema from "effect/Schema";

const IsRequest = Context.Reference<boolean>(
  "@louver/worker/rpc/hide-defects/IsRequest",
  { defaultValue: () => false }
);

export const asRequest = Effect.provideService(IsRequest, true);

/** Sends "Internal server error" in place of the details of a defect. */
export const HideDefects = Layer.effect(
  RpcServer.Protocol,
  Effect.gen(function* () {
    const protocol = yield* RpcServer.Protocol;

    const encodedDefect = yield* Schema.encodeEffect(
      protocol.codecFor(Schema.Defect())
    )(new Error("Internal server error")).pipe(Effect.orDie);

    const hideDefect = (response: RpcMessage.FromServerEncoded) => {
      if (Predicate.isTagged(response, "Defect")) {
        return RpcMessage.ResponseDefectEncoded(encodedDefect);
      }

      if (
        Predicate.isTagged(response, "Exit") &&
        Predicate.isTagged(response.exit, "Failure") &&
        Arr.some(response.exit.cause, Predicate.isTagged("Die"))
      ) {
        return RpcMessage.ResponseExitDieEncoded({
          encodedDefect,
          requestId: RpcMessage.RequestId(response.requestId),
        });
      }

      return response;
    };

    return RpcServer.Protocol.of({
      ...protocol,
      send: (clientId, response, transferables) =>
        Effect.flatMap(IsRequest, (isRequest) =>
          protocol.send(
            clientId,
            isRequest ? hideDefect(response) : response,
            transferables
          )
        ),
    });
  })
);
