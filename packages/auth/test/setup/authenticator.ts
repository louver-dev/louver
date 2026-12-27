import * as Arr from "effect/Array";
import * as Clock from "effect/Clock";
import * as Mac from "effect/crypto/Mac";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import type * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const letters = Str.split("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", "");
const bitsPerLetter = 5;
const bitsPerByte = 8;
const period = 30_000;
const digits = 6;

const bytesOf = (secret: string) => {
  const bits = secret.length * bitsPerLetter;
  const spare = bits % bitsPerByte;

  const number = Arr.reduce(
    Str.split(secret, ""),
    0n,
    (sum, letter) => sum * 32n + BigInt(letters.indexOf(letter))
  );

  const hex = (number / 2n ** BigInt(spare)).toString(16);

  return Hex.decode(Str.padStart(((bits - spare) / bitsPerByte) * 2, "0")(hex));
};

/** The code that an authenticator app shows now for `secret`, the key that the user scans. */
export const codeFor = Effect.fnUntraced(
  function* (secret: string) {
    const { sign } = yield* Mac.Mac;
    const secretBytes = yield* Effect.fromResult(bytesOf(secret));
    const key = yield* Mac.key(Mac.hmacSha1, secretBytes);
    const counter = new DataView(new ArrayBuffer(8));
    const now = yield* Clock.currentTimeMillis;

    counter.setBigUint64(0, BigInt(Math.floor(now / period)));

    const tag = yield* sign(key, new Uint8Array(counter.buffer));
    const view = new DataView(tag.buffer, tag.byteOffset);
    const start = view.getUint8(tag.length - 1) % 16;
    const number = view.getUint32(start) % 2 ** 31;

    return Str.padStart(digits, "0")(`${number % 10 ** digits}`);
  },
  Effect.provide(
    Mac.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto))
  )
);

const Started = Schema.Struct({
  backupCodes: Schema.NonEmptyArray(Schema.String),
  totpURI: Schema.String,
});

/** The user gets a new key for an authenticator app, but does not use it yet. */
export const startAuthenticator = (
  browser: HttpClient.HttpClient,
  password: Redacted.Redacted
) =>
  HttpClientRequest.post("/louver/auth/two-factor/enable").pipe(
    HttpClientRequest.bodyJsonUnsafe({ password: Redacted.value(password) }),
    browser.execute,
    Effect.flatMap(HttpClientResponse.schemaBodyJson(Started)),
    Effect.map(({ backupCodes: [backupCode], totpURI }) => ({
      address: totpURI,
      backupCode: Str.trim(backupCode),
      code: codeFor(new URL(totpURI).searchParams.get("secret") ?? ""),
    }))
  );
