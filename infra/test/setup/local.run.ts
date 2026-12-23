import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";

import { installation } from "#infra/installation.ts";

export default Alchemy.Stack(
  "louver-test",
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  installation
);
