import type { ServedUpdate } from "@louver/core/evaluation";
import type { EvaluationContext } from "@louver/core/ruleset/context";

import { eventReader } from "./event-stream.ts";

const badRequest = 400;
const unauthorized = 401;
const tooLong = 413;
const longestSilence = 45_000;
const firstDelay = 500;
const longestDelay = 30_000;
const growth = 2;
const jitter = 0.5;
const longestAbsence = 2000;

/** Louver rejected the SDK key or the context. The client does not connect again. */
export class RefusedError extends Error {
  override readonly name = "RefusedError";
}

const refusals = new Map([
  [tooLong, "Louver rejected the context because it is too long"],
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

const runtime: Partial<
  Pick<typeof globalThis, "addEventListener" | "document">
> = globalThis;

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
  { context, sdkKey, url }: Session,
  onFlags: Session["onFlags"],
  request: AbortController
) => {
  const waitForSignOfLife = () =>
    setTimeout(() => {
      request.abort(new Error("Louver sent nothing for 45 seconds"));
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
        signal: request.signal,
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
          if (!request.signal.aborted) {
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
 * Loads the flags of one context and gets changes. It reconnects until Louver rejects the request, sooner when the browser is online again. A hidden tab disconnects once it has flags, and connects again when it is visible.
 *
 * @param session - The context, and the functions to call when something happens.
 * @returns A function that ends the connection.
 */
export const followFlags = (session: Session) => {
  const connection = new AbortController();
  let delay = firstDelay;
  let delayOnline = firstDelay;
  let retries: ReturnType<typeof setTimeout>[] = [];
  let request: Partial<AbortController> = {};
  let leftAt = 0;
  let absence: ReturnType<typeof setTimeout> | undefined;

  const onFlags = (served: ServedUpdate) => {
    delay = firstDelay;

    delayOnline = firstDelay;

    session.onFlags(served);

    runtime.addEventListener?.(
      "visibilitychange",
      followVisibility,
      connection
    );

    if (runtime.document?.hidden === true) {
      pause();
    }
  };

  const pause = () => {
    for (const retry of retries) {
      clearTimeout(retry);
    }

    retries = [];

    request.abort?.();

    request = {};
  };

  const followVisibility = () => {
    clearTimeout(absence);

    if (runtime.document?.hidden === true) {
      leftAt = Date.now();

      absence = setTimeout(pause, longestAbsence);

      return;
    }

    if (!request.signal || Math.abs(leftAt - Date.now()) > longestAbsence) {
      void connect();
    }
  };

  const retryAfter = (wait: number) => {
    retries.push(
      setTimeout(() => {
        void connect();
      }, wait)
    );
  };

  const connect = async () => {
    pause();

    const current = new AbortController();

    request = current;

    try {
      await receive(session, onFlags, current);
    } catch (error) {
      if (request === current) {
        if (error instanceof RefusedError) {
          connection.abort();

          session.onRefused();
        } else {
          retryAfter(delay * (1 - jitter * Math.random()));

          delay = longer(delay);
        }

        session.onError(
          error instanceof Error ? error : new Error(String(error))
        );
      }
    }
  };

  runtime.addEventListener?.(
    "online",
    () => {
      if (delayOnline < delay) {
        delay = delayOnline;

        delayOnline = longer(delayOnline);

        if (retries.length > 0) {
          retryAfter(firstDelay * growth * Math.random());
        }
      }
    },
    connection
  );

  void connect();

  return () => {
    pause();

    connection.abort();
  };
};
