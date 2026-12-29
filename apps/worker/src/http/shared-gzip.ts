import { constants, crc32, deflateRaw } from "node:zlib";

import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fn from "effect/Function";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

const fromHex = Fn.flow(
  Schema.decodeResult(Schema.Uint8ArrayFromHex),
  Result.getOrThrow
);

const header = fromHex("1f8b08000000000000ff");
const lastBlock = fromHex("0300");

const packed = new WeakMap<Uint8Array, Deferred.Deferred<Uint8Array>>();

const compress = (chunk: Uint8Array) => {
  const known = packed.get(chunk);

  if (known !== undefined) {
    return known;
  }

  const result = Deferred.makeUnsafe<Uint8Array>();

  packed.set(chunk, result);

  deflateRaw(
    chunk,
    { finishFlush: constants.Z_SYNC_FLUSH },
    (failure, bytes) => {
      if (failure === null) {
        Deferred.doneUnsafe(result, Exit.succeed(bytes));
      } else {
        packed.delete(chunk);

        Deferred.doneUnsafe(result, Exit.die(failure));
      }
    }
  );

  return result;
};

/** Compresses a stream with gzip, so that a reader can use each chunk as soon as it arrives. Streams that send the same `Uint8Array` share the work and the compressed bytes. Do not change the content of a `Uint8Array` after you send it. */
export const sharedGzip = <E, R>(stream: Stream.Stream<Uint8Array, E, R>) =>
  stream.pipe(
    Stream.mapAccumEffect(
      () => ({ checksum: 0, length: 0 }),
      (sent, chunk) =>
        compress(chunk).pipe(
          Deferred.await,
          Effect.map((bytes) => [
            {
              checksum: crc32(chunk, sent.checksum),
              length: sent.length + chunk.length,
            },
            [bytes],
          ])
        ),
      {
        onHalt: ({ checksum, length }) => [
          lastBlock,
          new Uint8Array(Uint32Array.of(checksum, length).buffer),
        ],
      }
    ),
    Stream.prepend([header])
  );
