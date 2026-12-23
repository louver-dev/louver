import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";

import { installation } from "./installation.ts";

export default Alchemy.Stack(
  "louver",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  installation
);
