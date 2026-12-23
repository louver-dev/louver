import type { EvaluationContext } from "@louver/core/context";
import type { ServedFlags } from "@louver/core/evaluation";

import { eventReader } from "#client/event-stream.ts";
import { parseServedFlags } from "#client/served-flags.ts";

const longestSilence = 45_000;
const firstDelay = 500;
const longestDelay = 30_000;

/** Louver refuses the key or the context. Trying again would not help. */
export class RefusedError extends Error {
  override readonly name = "RefusedError";
}

const refusals = new Map([
  [400, "Louver cannot read this context"],
  [401, "Louver does not know this SDK key"],
]);

export interface ConnectionOptions {
  /** Where Louver runs, for example `https://louver.example.com`. */
  readonly url: string;
  /** A client key of the environment. It is public. */
  readonly sdkKey: string;
}

export interface Session extends ConnectionOptions {
  readonly context: EvaluationContext;
  readonly onError: (error: Error) => void;
  readonly onFlags: (served: ServedFlags) => void;
  readonly onRefused: () => void;
}

const receive = async (
  { context, onFlags, sdkKey, url }: Session,
  signal: AbortSignal
) => {
  const silence = new AbortController();

  const waitForSignOfLife = () =>
    setTimeout(() => {
      silence.abort(new Error("Louver has been silent for too long"));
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
        body: JSON.stringify({ context }),
        headers: {
          authorization: `Bearer ${sdkKey}`,
          "content-type": "application/json",
        },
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

/** Follows the flags of one context until it is stopped or Louver refuses. Returns a function that stops it. */
export const followFlags = (session: Session) => {
  const connection = new AbortController();
  let delay = firstDelay;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const onFlags = (served: ServedFlags) => {
    delay = firstDelay;
    session.onFlags(served);
  };

  const scheduleRetry = () => {
    if (!connection.signal.aborted) {
      retry = setTimeout(
        () => {
          void connect();
        },
        delay * (0.5 + Math.random() / 2)
      );
      delay = Math.min(delay * 2, longestDelay);
    }
  };

  const handle = (error: Error) => {
    if (connection.signal.aborted) {
      return;
    }

    if (error instanceof RefusedError) {
      session.onRefused();
    } else {
      scheduleRetry();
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

  void connect();

  return () => {
    clearTimeout(retry);
    connection.abort();
  };
};
