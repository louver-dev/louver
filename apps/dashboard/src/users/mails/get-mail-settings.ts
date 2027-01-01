import { MailRpcs } from "@louver/rpc/mails";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/** Whether the installation sends mails, and the name and the logo in them. Only owners can load it. */
export class GetMailSettings extends UiRpc.QueryService<GetMailSettings>()(
  "mails/GetMailSettings",
  {
    client: LouverClient,
    group: MailRpcs,
    staleTime: "1 minute",
    tag: "mails.settings",
  }
) {}
