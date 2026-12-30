import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

import type { StageSchema } from "#dashboard/components/entrance/entrance.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { CredentialsMessage } from "./messages.ts";

/** The seconds until the server allows the next attempt. */
export const WaitSchema = Schema.Struct({
  left: Schema.Natural,
  total: Schema.Natural,
});

export const noWait = { left: 0, total: 0 };

/** Counts a wait down. */
export const everySecond = Subscription.make(
  "Countdown",
  Stream.tick("1 second").pipe(
    Stream.drop(1),
    Stream.map(() => CredentialsMessage.TickedCountdown())
  )
);

export type Wait = typeof WaitSchema.Type;

/** The text of the button that sends the form. */
export const submitLabel = (
  i18n: Translator,
  options: {
    readonly stage: typeof StageSchema.Type;
    readonly text: string;
    readonly wait: Wait;
  }
) => {
  const { stage, text, wait } = options;

  if (wait.left > 0) {
    return i18n.text("signIn.wait", { count: wait.left });
  }

  return stage === "checking" ? i18n.text("form.working") : text;
};

/** What a screen reader says about the attempt and the wait. */
export const attemptNews = (
  i18n: Translator,
  { left, total }: Wait,
  stage: typeof StageSchema.Type
) => {
  if (left > 0) {
    return i18n.text("form.tooManyAttempts");
  }

  return {
    checking: i18n.text("form.working"),
    closed: "",
    open: "",
    rest: total > 0 ? i18n.text("form.waitIsOver") : "",
  }[stage];
};
