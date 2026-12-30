import * as Layer from "effect/Layer";

import { RunSaveConfig } from "#dashboard/flag-config/drafts/run-save-config.ts";
import { RunSaveSegment } from "#dashboard/flag-config/drafts/run-save-segment.ts";
import { LeaveProject } from "#dashboard/projects/changes/leave-project.ts";
import { AskUser } from "#dashboard/session/ask-user.ts";
import { SignOut } from "#dashboard/session/sign-out.ts";

/** What the workspace runs itself, so that it goes on when a page closes. */
export const Commands = Layer.mergeAll(
  AskUser.layer,
  LeaveProject.layer,
  RunSaveConfig.live,
  RunSaveSegment.live,
  SignOut.layer
);
