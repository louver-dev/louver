import type { SavedFlags } from "@louver/core/saved";
import { createLouver } from "@louver/js";
import { onTestFinished, vi } from "vite-plus/test";

import { save } from "./memory.ts";

/** What an app saved, with one flag that serves this color. */
export const savedColor = (color: string, version = 1) =>
  ({
    flags: {
      color: {
        clientSide: true,
        description: "",
        fallthrough: { type: "variant", variant: "first" },
        maintainer: "",
        name: "Color",
        offVariant: "first",
        on: true,
        rules: [],
        salt: "color",
        tags: [],
        targets: [],
        variants: [{ id: "first", value: color }],
      },
    },
    format: 1,
    sdkKeys: {},
    segments: {},
    version,
  }) satisfies SavedFlags;

export const passTime = async (seconds: number) => {
  await vi.advanceTimersByTimeAsync(seconds * 1000);
};

/** Fake time in steps of this many seconds, for a database that needs time to answer. `wait` ends only while `runFor` or `runUntil` runs. */
export const createClock = (step: number) => {
  const waiting = new Set<{
    readonly end: number;
    readonly resolve: (isOver: boolean) => void;
  }>();

  let steps = 0;

  const after = (seconds: number) => steps + Math.round(seconds / step);

  const runUntil = async (isOver: () => boolean) => {
    if (isOver()) {
      return;
    }

    await passTime(step);

    steps += 1;

    for (const wait of waiting) {
      if (wait.end <= steps) {
        waiting.delete(wait);

        wait.resolve(true);
      }
    }

    await runUntil(isOver);
  };

  return {
    runUntil,
    runFor: async (seconds: number) => {
      const end = after(seconds);

      await runUntil(() => steps >= end);
    },
    wait: async (seconds: number) => {
      const { promise, resolve } = Promise.withResolvers<boolean>();

      waiting.add({ end: after(seconds), resolve });

      await promise;
    },
  };
};

export const useFakeTime = () => {
  vi.useFakeTimers({
    toFake: ["Date", "clearTimeout", "performance", "setTimeout"],
  });

  onTestFinished(() => {
    vi.useRealTimers();
  });
};

/** Starts Louver with fake timers on a database that gives the next answer to each `load`. The last answer stays. */
export const startLouver = (
  ...answers: readonly (Promise<object> | SavedFlags)[]
) => {
  useFakeTime();

  const onError = vi.fn<(error: Error) => void>();
  let loads = 0;

  const load = async () => {
    const answer = answers[loads] ?? answers.at(-1);

    loads += 1;

    return await answer;
  };

  return {
    onError,
    loads: () => loads,
    louver: createLouver({
      database: { load, save },
      onError,
    }),
  };
};
