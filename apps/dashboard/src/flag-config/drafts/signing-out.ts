import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as UiSchema from "effect/ui/UiSchema";

import { AppRoute } from "#dashboard/routes.ts";
import { SignOut } from "#dashboard/session/sign-out.ts";
import { Answer } from "#dashboard/session/tab-session.ts";

import type { AllDraftsSchema } from "./all-drafts.ts";
import { Drafts, DraftsMessage, hasDrafts } from "./drafts.ts";
import { unwritten } from "./kept-drafts.ts";
import { SignOutSchema } from "./stored/draft-text.ts";

/**
 * What a page can ask for.
 *
 * - `CompletedSignOut`: who is signed in after the sign-out, and what the person gives up with it.
 * - `ClosedQuestion`: the person wants to stay.
 * - `ConfirmedSignOut`: the person signs out, also if they lose the drafts that the question was about.
 * - `PressedSignOut`: the person wants to sign out.
 */
export const SigningOutMessage = UiSchema.TaggedEnum({
  ClosedQuestion: {},
  CompletedSignOut: { answer: Answer, ...SignOutSchema.fields },
  ConfirmedSignOut: {},
  PressedSignOut: {},
});

/** `question` is what the open question is about: the drafts that the person loses, or a sign-out that did not work. It stays the same while the question is open. */
export const SigningOutSchema = Schema.Struct({
  isRunning: Schema.Boolean,
  question: Schema.Literals(["drafts", "failure"]),
  stage: Schema.Literals(["asking", "failed", "idle", "unsure"]),
});

const signOut = ({ entries }: typeof AllDraftsSchema.Type) => {
  const drafts = Rec.getSomes(unwritten({ entries, stored: {} }));

  return SignOut.make().pipe(
    Command.map(({ answer, startedAt }) =>
      SigningOutMessage.CompletedSignOut({ answer, drafts, startedAt })
    )
  );
};

/**
 * Ends the session and opens the sign-in. Every button for it sends `PressedSignOut`. The workspace asks
 * the person first if they lose drafts, and says so if it did not work, or if the server does not
 * say it. If there is a new draft by then, the next try asks first. The person loses all drafts of the
 * moment when the last try starts. What another tab changes after that is there again when the same
 * person signs in. While `isRunning` is true, let nobody start a draft, because the page goes away.
 */
export const SigningOut = Component.define({
  message: SigningOutMessage,
  model: SigningOutSchema,
  name: "SigningOut",
  reads: { drafts: Drafts },
  restore: false,
  shares: {
    receives: ["ClosedQuestion", "ConfirmedSignOut", "PressedSignOut"],
    value: ({ model }) => model,
  },
}).make({
  init: () => ({
    isRunning: false,
    question: "failure",
    stage: "idle",
  }),
  update: {
    ClosedQuestion: (state) => state.evolve({ stage: "idle" }),
    CompletedSignOut: (state, { answer, drafts, startedAt }) =>
      Answer.match(answer, {
        Nobody: () =>
          state.evolve({ stage: "idle" }).send(
            Drafts,
            DraftsMessage.ForgotDrafts({
              href: AppRoute.SignIn.href(),
              signOut: Option.some({ drafts, startedAt }),
            })
          ),
        Silence: () => state.evolve({ isRunning: false, stage: "unsure" }),
        Somebody: () => state.evolve({ isRunning: false, stage: "failed" }),
      }),
    ConfirmedSignOut: (state) => {
      const { isRunning, question } = state.model;

      if (isRunning) {
        return state.model;
      }

      return question === "failure" && hasDrafts(state.reads.drafts)
        ? state.evolve({ question: "drafts", stage: "asking" })
        : state.evolve({ isRunning: true }).run(signOut(state.reads.drafts));
    },
    PressedSignOut: (state) => {
      if (state.model.isRunning) {
        return state.model;
      }

      return hasDrafts(state.reads.drafts)
        ? state.evolve({ question: "drafts", stage: "asking" })
        : state
            .evolve({ isRunning: true, question: "failure" })
            .run(signOut(state.reads.drafts));
    },
  },
});
