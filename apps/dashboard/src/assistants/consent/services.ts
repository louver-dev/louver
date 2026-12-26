import * as Layer from "effect/Layer";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ReloadPage } from "../../components/reload-page.ts";
import { ListProjects } from "../../projects/queries/list-projects.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";
import { GetApplicant } from "../queries/get-applicant.ts";
import { Consent } from "../services/consent.ts";
import { SendAnswer } from "./send-answer.ts";

/** What the page of the consent needs. It stands outside the workspace, so it loads its data itself. */
export const ConsentServices = Layer.mergeAll(
  GetApplicant.layer,
  Layer.mergeAll(GetCurrentUser.layer, ListProjects.layer).pipe(
    Layer.provide(LouverClient.layer)
  ),
  ReloadPage.layer,
  SendAnswer.layer
).pipe(Layer.provide(Consent.layer));
