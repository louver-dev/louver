import { defaultMailBrand } from "@louver/contracts/mail/brand";
import { changeBrand } from "@louver/contracts/mail/brand-changes";
import { MailNotSent } from "@louver/contracts/mail/not-sent";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";

import type { HandlersOf } from "#test/setup/louver/calls.ts";

export interface MailsStart {
  /** Why the mail server takes no mail. Without it, every mail arrives. */
  readonly mailProblem?: string | undefined;
  /** Whether Louver sends mails. */
  readonly sendsMails?: boolean;
}

/** Answers the page about the mails. */
export const startMails = Effect.fnUntraced(function* ({
  mailProblem,
  sendsMails = false,
}: MailsStart) {
  const brand = yield* Ref.make(defaultMailBrand);

  return {
    "mails.saveBrand": (changes) =>
      Ref.update(brand, (current) => changeBrand(current, changes)),
    "mails.sendTest": () =>
      mailProblem === undefined
        ? Effect.void
        : Effect.fail(new MailNotSent({ reason: mailProblem })),
    "mails.settings": () =>
      brand.pipe(
        Ref.get,
        Effect.map((current) => ({ brand: current, isOn: sendsMails }))
      ),
  } satisfies HandlersOf<"mails">;
});
