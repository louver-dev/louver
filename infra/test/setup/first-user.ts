import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import { AppRpcs } from "@louver/rpc/app";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";

const callsTo = (url: string) =>
  RpcClient.make(AppRpcs, { flatten: true }).pipe(
    Effect.provide(
      RpcClient.layerProtocolHttp({ url: `${url}/louver/rpc` }).pipe(
        Layer.provide(RpcSerialization.layerNdjson)
      )
    )
  );

/** The setup code in a line of the log, if it has one. */
export const setupCodeIn = (line: string) =>
  /(?<=setup code )[\da-f]{32}/u.exec(line)?.[0];

/** Creates the first user of the installation at `url`. */
export const setUp = Effect.fnUntraced(function* (url: string, code: string) {
  const call = yield* callsTo(url);

  return yield* call("setup.run", {
    code: Redacted.make(code),
    email: EmailSchema.make("owner@example.com"),
    name: NameSchema.make("First Owner"),
    password: Redacted.make("correct horse battery"),
  });
});

export const isSetUp = Effect.fnUntraced(function* (url: string) {
  const call = yield* callsTo(url);

  return yield* call("setup.isDone", undefined);
});
