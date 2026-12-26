import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { AppRoute } from "../../routes.ts";
import { SignOut } from "../../session/sign-out.ts";
import { Answer } from "../../session/tab-session.ts";
import { Drafts, DraftsMessage, hasDrafts } from "./drafts.ts";

const PlaceSchema = Schema.Literals(["menu", "page"]);

/**
 * What a page can ask for.
 *
 * - `Answered`: who is signed in after the sign-out.
 * - `Closed`: the person wants to stay.
 * - `Confirmed`: the person signs out, also if they lose the drafts that the question was about.
 * - `Pressed`: the person wants to sign out, with the button at `place`.
 */
export const SigningOutMessage = UiSchema.TaggedEnum({
  Answered: { answer: Answer },
  Closed: {},
  Confirmed: {},
  Pressed: { place: PlaceSchema },
});

/** `question` is what the open question is about: the drafts that the person loses, or a sign-out that did not work. It stays the same while the question is open. */
export const SigningOutSchema = Schema.Struct({
  isRunning: Schema.Boolean,
  place: PlaceSchema,
  question: Schema.Literals(["drafts", "failure"]),
  stage: Schema.Literals(["asking", "failed", "idle", "unsure"]),
});

const signOut = SignOut.make().pipe(
  Command.map((answer) => SigningOutMessage.Answered({ answer }))
);

/**
 * Ends the session and opens the sign-in. Every button for it sends `Pressed`. The workspace asks
 * the person first if they lose drafts, and says so if it did not work, or if the server does not
 * say it. If there is a new draft by then, the next try asks first. While `isRunning` is true, let
 * nobody start a draft, because it gets lost.
 */
export const SigningOut = Component.define({
  message: SigningOutMessage,
  model: SigningOutSchema,
  name: "SigningOut",
  reads: { drafts: Drafts },
  restore: false,
  shares: {
    receives: ["Closed", "Confirmed", "Pressed"],
    value: ({ model }) => model,
  },
}).make({
  init: () => ({
    isRunning: false,
    place: "menu",
    question: "failure",
    stage: "idle",
  }),
  update: {
    Answered: (state, { answer }) =>
      Answer.match(answer, {
        Nobody: () =>
          state
            .evolve({ stage: "idle" })
            .send(Drafts, DraftsMessage.Forgot())
            .run(
              Router.Load.make({ href: AppRoute.SignIn.href() }).pipe(
                Command.asNoop
              )
            ),
        Silence: () => state.evolve({ isRunning: false, stage: "unsure" }),
        Somebody: () => state.evolve({ isRunning: false, stage: "failed" }),
      }),
    Closed: (state) => state.evolve({ stage: "idle" }),
    Confirmed: (state) => {
      const { isRunning, question } = state.model;

      if (isRunning) {
        return state.model;
      }

      return question === "failure" && hasDrafts(state.reads.drafts)
        ? state.evolve({ question: "drafts", stage: "asking" })
        : state.evolve({ isRunning: true }).run(signOut);
    },
    Pressed: (state, { place }) => {
      if (state.model.isRunning) {
        return state.model;
      }

      return hasDrafts(state.reads.drafts)
        ? state.evolve({ place, question: "drafts", stage: "asking" })
        : state
            .evolve({ isRunning: true, question: "failure", place })
            .run(signOut);
    },
  },
});
