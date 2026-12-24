const bucketCount = 100_000;

const encoder = new TextEncoder();

const rotateLeft = (value: number, bits: number) =>
  (value << bits) | (value >>> (32 - bits));

const scramble = (block: number) =>
  Math.imul(rotateLeft(Math.imul(block, 0xcc_9e_2d_51), 15), 0x1b_87_35_93);

const finalize = (hash: number) => {
  const first = Math.imul(hash ^ (hash >>> 16), 0x85_eb_ca_6b);
  const second = Math.imul(first ^ (first >>> 13), 0xc2_b2_ae_35);

  return (second ^ (second >>> 16)) >>> 0;
};

const murmur3 = (text: string) => {
  const bytes = encoder.encode(text);
  const tail = bytes.length - (bytes.length % 4);
  const padded = new Uint8Array(tail + 4);

  padded.set(bytes);

  const blocks = new DataView(padded.buffer);
  let hash = 0;

  for (let offset = 0; offset < tail; offset += 4) {
    const mixed = hash ^ scramble(blocks.getInt32(offset, true));

    hash = Math.imul(rotateLeft(mixed, 13), 5) + 0xe6_54_6b_64;
  }

  return finalize(hash ^ scramble(blocks.getInt32(tail, true)) ^ bytes.length);
};

export const bucketOf = (salt: string, contextKey: string) =>
  Math.floor((murmur3(`${salt}:${contextKey}`) / 2 ** 32) * bucketCount);
