import type { SetupCodeSchema } from "@louver/contracts/user/setup";
import { AlreadySetUp, WrongSetupCode } from "@louver/contracts/user/setup";
import * as Context from "effect/Context";
import * as Mac from "effect/crypto/Mac";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { Users } from "./users.ts";

type SetUp = (typeof Users)["Service"]["setUp"];

const codeBytes = 16;
const encoder = new TextEncoder();

const makeCode = Effect.fnUntraced(function* (secret: Redacted.Redacted) {
  const { sign } = yield* Mac.Mac;

  const key = yield* Mac.key(
    Mac.hmacSha256,
    encoder.encode(Redacted.value(secret))
  );

  const tag = yield* sign(key, encoder.encode("louver setup code"));

  return Hex.encode(tag.subarray(0, codeBytes));
}, Effect.orDie);

/** Creates the first owner of an installation. */
export class Setup extends Context.Service<
  Setup,
  {
    readonly isDone: Effect.Effect<boolean>;
    /** Creates the first owner. It needs the setup code from the log. After a wrong code, the log shows the correct code again, at most once a minute. */
    readonly run: (
      owner: Parameters<SetUp>[0] & {
        readonly code: typeof SetupCodeSchema.Type;
      }
    ) => Effect.Effect<
      Effect.Success<ReturnType<SetUp>>,
      AlreadySetUp | WrongSetupCode
    >;
  }
>()("@louver/auth/user/setup") {
  /** Logs the setup code on each start until the installation has an owner. The code depends only on `secret`, the secret of `Auth.layer`. */
  static readonly layer = (secret: Redacted.Redacted) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const { isSetUp, setUp } = yield* Users;
        const contextOfStart = yield* Effect.context();
        const expected = yield* makeCode(secret);

        const logCode = Effect.logInfo(
          `Louver has no user yet. To create the first one, use the setup code ${expected}`
        );

        const logCodeAgain = yield* logCode.pipe(
          Effect.updateContext((_: Context.Context<never>) => contextOfStart),
          Effect.cachedWithTTL("1 minute")
        );

        yield* Effect.when(
          logCode,
          Effect.map(isSetUp, (done) => !done)
        );

        return {
          isDone: isSetUp,
          run: Effect.fn("Setup.run")(function* ({ code, ...owner }) {
            if (yield* isSetUp) {
              return yield* new AlreadySetUp();
            }

            const isCorrect = Mac.timingSafeEqual(
              code.pipe(Redacted.value, Str.trim, (text) =>
                encoder.encode(text)
              ),
              encoder.encode(expected)
            );

            if (!isCorrect) {
              yield* logCodeAgain;

              return yield* new WrongSetupCode();
            }

            return yield* setUp(owner);
          }),
        };
      })
    ).pipe(
      Layer.provide([Users.layer, Mac.layerWebCrypto]),
      Layer.provide(SecureRandom.layerWebCrypto)
    );
}
