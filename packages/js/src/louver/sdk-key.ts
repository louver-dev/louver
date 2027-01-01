import type { SavedSdkKey } from "@louver/core/saved";

const randomBytes = 32;
const shownFrom = -4;
const hexDigits = 16;
const digitsOfByte = 2;
const secretForm = /^louver_(?:client|server)_[\w-]{43}$/u;

const randomText = () =>
  btoa(
    String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(randomBytes)))
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

/**
 * Tells if a text can be the secret of an SDK key.
 *
 * @param text - The text that somebody sent.
 * @returns Whether it has the right form.
 */
export const isSecret = (text: string) => secretForm.test(text);

/**
 * Hashes a secret.
 *
 * @param secret - The secret of an SDK key.
 * @returns The SHA-256 as 64 hex digits.
 */
export const hashOf = async (secret: string) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret)
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(hexDigits).padStart(digitsOfByte, "0")
  ).join("");
};

/**
 * Creates an SDK key.
 *
 * @returns The secret, which nobody can read later, and what to save.
 */
export const newSdkKey = async ({
  kind,
  name,
}: Pick<SavedSdkKey, "kind" | "name">) => {
  const secret = `louver_${kind}_${randomText()}`;

  const saved = {
    createdAt: new Date().toISOString(),
    hash: await hashOf(secret),
    lastCharacters: secret.slice(shownFrom),
    kind,
    name,
  } satisfies SavedSdkKey;

  return { id: crypto.randomUUID(), saved, secret };
};
