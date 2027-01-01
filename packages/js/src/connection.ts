import { missingServer } from "@louver/core/sdk/address";

import { eventReader } from "./event-stream.ts";

const longestSilence = 45_000;
const firstDelay = 500;
const longestDelay = 30_000;
const growth = 2;
const jitter = 0.5;
const longestAbsence = 2000;

const problems: Session["refusals"] = { 404: missingServer };

/** Louver rejected the SDK key or the context, so Louver does not connect again. */
export class RefusedError extends Error {
  override readonly name = "RefusedError";
}

/** What to ask an app that serves flags, and the functions to call when something happens. */
export interface Session {
  /** The whole address of the request. */
  readonly url: string;
  /** The rest of the request. */
  readonly init: {
    readonly body?: string;
    readonly headers?: Readonly<Record<string, string>>;
    readonly method?: "POST";
  };
  /** What to tell the developer, by the status that ends the connection for good. */
  readonly refusals: Readonly<Partial<Record<number, string>>>;
  /** Gets the data of each event. Fails if it does not fit. */
  readonly onData: (data: string) => void;
  readonly onError: (error: Error) => void;
  readonly onRefused: () => void;
}

const runtime: Partial<
  Pick<typeof globalThis, "addEventListener" | "document">
> = globalThis;

const longer = (delay: number) => Math.min(delay * growth, longestDelay);

const startLater = (start: () => Promise<void>, wait: number) =>
  setTimeout(() => {
    void start();
  }, wait);

const receive = async (
  { init, refusals, url }: Session,
  onData: Session["onData"],
  request: AbortController
) => {
  const waitForSignOfLife = () =>
    setTimeout(() => {
      request.abort(new Error("Louver sent nothing for 45 seconds"));
    }, longestSilence);

  let timer = waitForSignOfLife();

  try {
    const response = await fetch(url, {
      ...init,
      signal: request.signal,
    });

    const refusal = refusals[response.status];

    if (refusal !== undefined) {
      throw new RefusedError(refusal);
    }

    if (!response.ok || !response.body) {
      throw new Error(
        problems[response.status] ??
          `Louver answered with status ${response.status}`
      );
    }

    await response.body.pipeThrough(new TextDecoderStream()).pipeTo(
      eventReader(
        (event) => {
          if (!request.signal.aborted) {
            onData(event);
          }
        },
        () => {
          clearTimeout(timer);

          timer = waitForSignOfLife();
        }
      )
    );

    return new Error("Louver closed the connection");
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Gets flags and their changes. It reconnects until Louver rejects the request, sooner when the browser is online again. A hidden tab disconnects once it has flags, and connects again when it is visible.
 *
 * @param session - What to ask, and the functions to call when something happens.
 * @returns A function that ends the connection.
 */
export const follow = (session: Session) => {
  const connection = new AbortController();
  let delay = firstDelay;
  let delayOnline = firstDelay;
  let retries: ReturnType<typeof setTimeout>[] = [];
  let request: Partial<AbortController> = {};
  let reported = "";
  let leftAt = 0;
  let absence: ReturnType<typeof setTimeout> | undefined;

  const onData = (data: string) => {
    session.onData(data);

    reported = "";

    delay = firstDelay;

    delayOnline = firstDelay;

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

  const connect = async () => {
    pause();

    const current = new AbortController();

    request = current;

    const error = await receive(session, onData, current);

    if (request === current) {
      if (error instanceof RefusedError) {
        pause();

        connection.abort();

        session.onRefused();
      } else {
        retries.push(startLater(connect, delay * (1 - jitter * Math.random())));

        delay = longer(delay);
      }

      const text = String([error, error.cause]);

      if (text !== reported) {
        session.onError(error);
      }

      reported = text;
    }
  };

  runtime.addEventListener?.(
    "online",
    () => {
      if (delayOnline < delay) {
        delay = delayOnline;

        delayOnline = longer(delayOnline);

        if (retries.length > 0) {
          retries.push(
            startLater(connect, firstDelay * growth * Math.random())
          );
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
