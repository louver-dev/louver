import type { ServedUpdate } from "@louver/core/evaluation";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { RulesetUpdate } from "@louver/core/ruleset/update";

import type { followDatabase } from "./follow-database.ts";

const longestSilence = 8000;
const signOfLife = ": keepalive\n\n";

/**
 * Sends the flags to one SDK as server-sent events: first everything, and after each change what is different. A reader that is slow gets several changes as one.
 *
 * @returns The body of the response. It ends when `isAllowed` says so.
 */
export const streamFlags = ({
  followed: { keepFresh, listen, ruleset },
  isAllowed,
  updateFor,
}: {
  readonly followed: Pick<
    ReturnType<typeof followDatabase>,
    "keepFresh" | "listen" | "ruleset"
  >;
  readonly isAllowed: () => boolean;
  /** Returns what the SDK needs, or `undefined` if nothing is different for it. */
  readonly updateFor: (
    before: Ruleset | undefined,
    after: Ruleset
  ) => RulesetUpdate | ServedUpdate | undefined;
}) => {
  let sent: Ruleset | undefined;
  let isOpen = true;
  let wake: (() => void) | undefined;

  const nextUpdate = () => {
    const before = sent;

    sent = ruleset();

    return sent === before ? undefined : updateFor(before, sent);
  };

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

    const update = nextUpdate();

    if (update !== undefined) {
      return `data: ${JSON.stringify(update)}\n\n`;
    }

    const silence = silentUntil - performance.now();

    if (silence <= 0) {
      return signOfLife;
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
      const event = await nextEvent(performance.now() + longestSilence);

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
