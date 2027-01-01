import { wholeWeight } from "#core/ruleset/serve.ts";

const encoder = new TextEncoder();
const mostBytesPerCharacter = 3;
const shared = new Uint8Array(1024);
const sharedBlocks = new DataView(shared.buffer);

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
  const longest = text.length * mostBytesPerCharacter;
  const bytes = longest > shared.length ? new Uint8Array(longest) : shared;
  const { written: length } = encoder.encodeInto(text, bytes);
  const tail = length - (length % 4);
  const blocks = bytes === shared ? sharedBlocks : new DataView(bytes.buffer);
  let hash = 0;

  for (let offset = 0; offset < tail; offset += 4) {
    const mixed = hash ^ scramble(blocks.getInt32(offset, true));

    hash = Math.imul(rotateLeft(mixed, 13), 5) + 0xe6_54_6b_64;
  }

  let rest = 0;

  for (let index = tail; index < length; index += 1) {
    rest |= blocks.getUint8(index) << ((index - tail) * 8);
  }

  return finalize(hash ^ scramble(rest) ^ length);
};

export const bucketOf = (salt: string, contextKey: string) =>
  Math.floor((murmur3(`${salt}:${contextKey}`) / 2 ** 32) * wholeWeight);
