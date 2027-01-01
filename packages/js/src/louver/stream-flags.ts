import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { signOfLife } from "@louver/core/sdk/events";

import type { followDatabase } from "./follow-database.ts";

/**
 * Sends the flags to one SDK as server-sent events: first everything, and after each change what is different. A reader that is slow gets several changes as one.
 *
 * @returns The body of the response. It ends when `isAllowed` says so.
 */
export const streamFlags = ({
  followed: { keepFresh, listen, ruleset },
  isAllowed,
  nextEvent: nextEventFor,
}: {
  readonly followed: Pick<
    ReturnType<typeof followDatabase>,
    "keepFresh" | "listen" | "ruleset"
  >;
  readonly isAllowed: () => boolean;
  /** Returns the event for the newest rules, or `undefined` if nothing is different for the SDK. */
  readonly nextEvent: (ruleset: Ruleset) => string | undefined;
}) => {
  let isOpen = true;
  let wake: (() => void) | undefined;

  const waitForChange = async (time: number) => {
    const { promise, resolve } = Promise.withResolvers<undefined>();

    const timer = setTimeout(resolve, time);

    wake = () => {
      resolve(undefined);
    };

    const stop = listen(wake);

    await promise;

    clearTimeout(timer);

    stop();
  };

  const nextEvent = async (
    silentUntil: number
  ): Promise<string | undefined> => {
    if (!isOpen || !isAllowed()) {
      return undefined;
    }

    const event = nextEventFor(ruleset());

    if (event !== undefined) {
      return event;
    }

    const silence = silentUntil - performance.now();

    if (silence <= 0) {
      return signOfLife.event;
    }

    await waitForChange(Math.min(silence, keepFresh()));

    return await nextEvent(silentUntil);
  };

  const encoder = new TextEncoder();

  const source: UnderlyingDefaultSource<Uint8Array> = {
    cancel: () => {
      isOpen = false;

      wake?.();
    },
    pull: async (controller) => {
      const event = await nextEvent(performance.now() + signOfLife.after);

      if (event !== undefined) {
        controller.enqueue(encoder.encode(event));

        return;
      }

      if (isOpen) {
        controller.close();
      }
    },
  };

  return new ReadableStream(source, { highWaterMark: 0 });
};
