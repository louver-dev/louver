import {
  contextsLost,
  problemWithContexts,
} from "@louver/core/sdk/contexts-request";

const oneDay = 86_400_000;
const longestAnswer = 30_000;

/**
 * Tells a Louver server which attributes the users of the app have. The flags work without it, so an older server is no problem.
 *
 * @param request - The address, the SDK key and the description.
 * @param onError - Gets each problem, but the same one only once until the server accepts the description.
 * @returns `start` sends the description now and then each day. It does nothing if that runs already. After `stop`, it can start again.
 */
export const describeUsers = (
  {
    body,
    key,
    url,
  }: {
    readonly body: string;
    readonly key: string;
    readonly url: string;
  },
  onError: (error: Error) => void
) => {
  let isRunning = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = new AbortController();
  let reported = "";

  const report = (error: Error) => {
    if (error.message !== "" && error.message !== reported) {
      onError(error);
    }

    reported = error.message;
  };

  const send = async ({ signal }: AbortController) => {
    timer = setTimeout(() => {
      void send(running);
    }, oneDay);

    try {
      const answer = await fetch(url, {
        body,
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
        },
        method: "PUT",
        signal: AbortSignal.any([signal, AbortSignal.timeout(longestAnswer)]),
      });

      await answer.body?.cancel();

      report(new Error(problemWithContexts(answer.status)));
    } catch (error) {
      if (!signal.aborted) {
        report(new Error(contextsLost, { cause: error }));
      }
    }
  };

  return {
    start: () => {
      if (!isRunning) {
        isRunning = true;

        running = new AbortController();

        void send(running);
      }
    },
    stop: () => {
      isRunning = false;

      clearTimeout(timer);

      running.abort();
    },
  };
};
