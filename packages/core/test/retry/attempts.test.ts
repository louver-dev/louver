import { InvalidChangeError } from "@louver/core/change/invalid-change-error";
import { deleteSdkKey } from "@louver/core/change/sdk-key-steps";
import { attemptsOf } from "@louver/core/retry/attempts";
import { nothingSaved } from "@louver/core/saved";
import { keepNewest } from "@louver/core/saved/newest-flags";
import { describe, expect, it } from "vite-plus/test";

import { at, editor, savedAfter, serveColor } from "#test/setup/changes.ts";

const admin = { id: "1", role: "admin" } as const;

const red = { ...savedAfter(serveColor("red")), version: 9 };

const startWithNewerFlags = (times: readonly number[]) => {
  const left = [...times];
  const newest = keepNewest(() => left.shift() ?? Number(times.at(-1)));

  newest.confirm(red, true);

  return newest;
};

const confirm = (attempt: {
  readonly confirm?: () => { readonly isNewest: boolean };
}) => attempt.confirm?.();

describe(attemptsOf, () => {
  it("does not end well when it was refused, also if the flags stop being behind at that moment", () => {
    const newest = startWithNewerFlags([0, 30_000, 30_001]);

    const attempts = attemptsOf(newest, {
      person: admin,
      saved: nothingSaved,
      step: deleteSdkKey("unknown"),
    });

    expect(attempts.next(at)).toStrictEqual({ todo: "wait" });

    attempts.retry(nothingSaved);

    expect(() => attempts.next(at)).toThrow(InvalidChangeError);
  });

  it("does not hide flags that arrived during a slow `save`, also after a restore", () => {
    const newest = startWithNewerFlags([0]);

    const attempt = attemptsOf(newest, {
      person: editor,
      saved: nothingSaved,
      step: serveColor("blue"),
    }).next(at);

    const later = { ...savedAfter(serveColor("green")), version: 10 };

    newest.confirm(later);

    expect(confirm(attempt)).toMatchObject({
      after: { version: 1 },
      isNewest: false,
    });

    expect(newest.saved()).toBe(later);
  });

  it("waits longer after each round, but at most 400 milliseconds on average", () => {
    const attempts = attemptsOf(
      keepNewest(() => 0),
      { person: editor, saved: nothingSaved, step: serveColor("red") }
    );

    const pauses = Array.from({ length: 6 }, (_, index) => {
      attempts.next(at);

      const wait = attempts.pause(0.5);

      attempts.retry({ ...nothingSaved, version: index + 1 });

      return wait;
    });

    expect(pauses).toStrictEqual([25, 50, 100, 200, 400, 400]);
  });
});
