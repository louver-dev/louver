import * as Layer from "effect/Layer";

import { RunSaveConfig } from "../flag-config/drafts/run-save-config.ts";
import { RunSaveSegment } from "../flag-config/drafts/run-save-segment.ts";
import { LeaveProject } from "../projects/changes/leave-project.ts";
import { AskUser } from "../session/ask-user.ts";
import { SignOut } from "../session/sign-out.ts";

/** What the workspace runs itself, so that it goes on when a page closes. */
export const Commands = Layer.mergeAll(
  AskUser.layer,
  LeaveProject.layer,
  RunSaveConfig.live,
  RunSaveSegment.live,
  SignOut.layer
);
