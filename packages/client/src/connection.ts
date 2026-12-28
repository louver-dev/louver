import type { ServedUpdate } from "@louver/core/evaluation";
import type { EvaluationContext } from "@louver/core/ruleset/context";

import { eventReader } from "./event-stream.ts";

const badRequest = 400;
const unauthorized = 401;
const longestSilence = 45_000;
const firstDelay = 500;
const longestDelay = 30_000;
const growth = 2;
const jitter = 0.5;

/** Louver rejected the SDK key or the context. The client does not connect again. */
export class RefusedError extends Error {
  override readonly name = "RefusedError";
}

const refusals = new Map([
  [
    badRequest,
    'Louver rejected the context. Each kind needs a key, for example { user: { key: "u1" } }',
  ],
  [
    unauthorized,
    "Louver does not know this SDK key. Make sure that nobody deleted it",
  ],
]);

/** The app that serves the flags, and the key for it. */
export interface ConnectionOptions {
  /** The address of the app that serves the flags, for example `https://louver.example.com`. */
  readonly url: string;
  /** An SDK key with the kind `client`. This key is public. */
  readonly sdkKey: string;
}

/** The flags of one context, and the functions to call when something happens. */
export interface Session extends ConnectionOptions {
  readonly context: EvaluationContext;
  readonly onError: (error: Error) => void;
  readonly onFlags: (served: ServedUpdate) => void;
  readonly onRefused: () => void;
}

const runtime: Partial<Pick<typeof globalThis, "addEventListener">> =
  globalThis;

const longer = (delay: number) => Math.min(delay * growth, longestDelay);

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isServedFlags = (value: unknown): value is ServedUpdate =>
  isObject(value) && "flags" in value && isObject(value.flags);

const parseServedFlags = (text: string) => {
  const parsed: unknown = JSON.parse(text);

  if (!isServedFlags(parsed)) {
    throw new Error("Louver sent a response that does not contain flags");
  }

  return parsed;
};

const receive = async (
  { context, onFlags, sdkKey, url }: Session,
  signal: AbortSignal
) => {
  const silence = new AbortController();

  const waitForSignOfLife = () =>
    setTimeout(() => {
      silence.abort(new Error("Louver sent nothing for 45 seconds"));
    }, longestSilence);

  let timer = waitForSignOfLife();

  const signsOfLife = new TransformStream<
    Uint8Array<ArrayBuffer>,
    Uint8Array<ArrayBuffer>
  >({
    transform: (chunk, controller) => {
      clearTimeout(timer);

      timer = waitForSignOfLife();

      controller.enqueue(chunk);
    },
  });

  try {
    const response = await fetch(
      `${url.replace(/\/$/u, "")}/louver/sdk/flags`,
      {
        body: JSON.stringify({ context, sdkKey }),
        method: "POST",
        signal: AbortSignal.any([signal, silence.signal]),
      }
    );

    const refusal = refusals.get(response.status);

    if (refusal !== undefined) {
      throw new RefusedError(refusal);
    }

    if (!response.ok || response.body === null) {
      throw new Error(`Louver answered with status ${response.status}`);
    }

    await response.body
      .pipeThrough(signsOfLife)
      .pipeThrough(new TextDecoderStream())
      .pipeTo(
        eventReader((event) => {
          if (!signal.aborted) {
            onFlags(parseServedFlags(event));
          }
        })
      );

    throw new Error("Louver closed the connection");
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Loads the flags of one context and gets changes. It reconnects until Louver rejects the request, sooner when the browser is online again.
 *
 * @param session - The context, and the functions to call when something happens.
 * @returns A function that ends the connection.
 */
export const followFlags = (session: Session) => {
  const connection = new AbortController();
  let delay = firstDelay;
  let delayOnline = firstDelay;
  let retries: ReturnType<typeof setTimeout>[] = [];

  const onFlags = (served: ServedUpdate) => {
    delay = firstDelay;

    delayOnline = firstDelay;

    session.onFlags(served);
  };

  const cancelRetries = () => {
    for (const retry of retries) {
      clearTimeout(retry);
    }

    retries = [];
  };

  const retryAfter = (wait: number) => {
    retries.push(
      setTimeout(() => {
        cancelRetries();

        void connect();
      }, wait)
    );
  };

  const retrySooner = () => {
    if (delayOnline < delay) {
      delay = delayOnline;

      delayOnline = longer(delayOnline);

      if (retries.length > 0) {
        retryAfter(firstDelay * growth * Math.random());
      }
    }
  };

  const handle = (error: Error) => {
    if (connection.signal.aborted) {
      return;
    }

    if (error instanceof RefusedError) {
      connection.abort();

      session.onRefused();
    } else {
      retryAfter(delay * (1 - jitter * Math.random()));

      delay = longer(delay);
    }

    session.onError(error);
  };

  const connect = async () => {
    try {
      await receive({ ...session, onFlags }, connection.signal);
    } catch (error) {
      handle(
        error instanceof Error
          ? error
          : new Error("The connection to Louver failed", { cause: error })
      );
    }
  };

  runtime.addEventListener?.("online", retrySooner, {
    signal: connection.signal,
  });

  void connect();

  return () => {
    cancelRetries();

    connection.abort();
  };
};
