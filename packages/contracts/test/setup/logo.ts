import * as Base64 from "effect/encoding/Base64";

const bytesOfSize = 4;

const numberOf = (value: number) => {
  const view = new DataView(new ArrayBuffer(bytesOfSize));

  view.setUint32(0, value);

  return new Uint8Array(view.buffer);
};

/** The first bytes of a PNG with this size in Base64, filled up to `length` bytes. */
export const logoOf = (width: number, height: number, length = 100) => {
  const bytes = new Uint8Array(length);

  bytes.set([
    ...new TextEncoder().encode("?PNG\r\n\u001A\n\0\0\0\rIHDR"),
    ...numberOf(width),
    ...numberOf(height),
  ]);

  bytes.set([0x89]);

  return Base64.encode(bytes);
};
