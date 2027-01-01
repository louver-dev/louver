import * as Layer from "effect/Layer";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { GetApplicant } from "#dashboard/assistants/queries/get-applicant.ts";
import { Consent } from "#dashboard/assistants/services/consent.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { ReloadPage } from "#dashboard/components/reload-page.ts";
import { CheckProjects } from "#dashboard/projects/queries/projects/check-projects.ts";
import {
  FindProjects,
  projectAnswers,
} from "#dashboard/projects/queries/projects/find-projects.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

import { SendAnswer } from "./send-answer.ts";

/** What the page of the consent needs. It stands outside the workspace, so it loads its data itself. */
export const ConsentServices = Layer.mergeAll(
  GetApplicant.layer,
  Layer.mergeAll(
    CheckProjects.layer,
    FindProjects.layer,
    GetCurrentUser.layer
  ).pipe(Layer.provide(LouverClient.layer)),
  ReloadPage.layer,
  SendAnswer.layer
).pipe(Layer.provide(Consent.layer));

/** Asks again for everything that the page of the consent shows. */
export const RetryRequest = loadAgain(
  "assistants/RetryRequest",
  GetApplicant,
  GetCurrentUser,
  ...projectAnswers
);
