import { hasKeyForm, isObject } from "#core/check/plain.ts";
import { isBoolean, isNumber, isText } from "#core/scalar.ts";

import type {
  AttributeValue,
  ContextEntry,
  EvaluationContext,
} from "./context.ts";

const isAttribute = (value: unknown): value is AttributeValue =>
  [value]
    .flat()
    .every(
      (scalar) =>
        isText(scalar) ||
        isBoolean(scalar) ||
        (isNumber(scalar) && Number.isFinite(scalar))
    );

const isEntry = (value: unknown): value is ContextEntry => {
  const attributes = new Map<string, unknown>(
    isObject(value) ? Object.entries(value) : []
  );

  const key = attributes.get("key");

  return (
    isText(key) &&
    key !== "" &&
    [...attributes].every(
      ([name, attribute]) => name !== "" && isAttribute(attribute)
    )
  );
};

const isContext = (value: unknown): value is EvaluationContext =>
  isObject(value) &&
  Object.entries(value).every(
    ([kind, entry]) => hasKeyForm(kind) && isEntry(entry)
  );

/** What a browser sends to get the flags of one context. */
export interface FlagsRequest {
  readonly context: EvaluationContext;
  readonly sdkKey: string;
}

const isFlagsRequest = (value: unknown): value is FlagsRequest => {
  const body = new Map<string, unknown>(
    isObject(value) ? Object.entries(value) : []
  );

  return isContext(body.get("context")) && isText(body.get("sdkKey"));
};

/**
 * Reads the body of a request for flags. Fails if the body does not fit. Each kind of the context needs a key.
 *
 * @param text - The body.
 * @returns The context and the SDK key.
 */
export const readFlagsRequest = (text: string) => {
  const body: unknown = JSON.parse(text);

  if (!isFlagsRequest(body)) {
    throw new TypeError("This is not a request for flags");
  }

  return body;
};
