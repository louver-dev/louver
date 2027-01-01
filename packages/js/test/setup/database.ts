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
