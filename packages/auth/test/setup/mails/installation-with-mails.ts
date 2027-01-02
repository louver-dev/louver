import { auditWithNames } from "@louver/auth/audit";
import { Mails } from "@louver/auth/mails";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Owner } from "#test/setup/installation.ts";
import { Server } from "#test/setup/node.ts";
import { baseUrl, servicesWith } from "#test/setup/services.ts";

import { MailServer } from "./mail-server.ts";

/** An installation with an owner, in which the mails for other people wait until the test calls `sendDue`. */
export const InstallationWithMails = Owner.layer.pipe(
  Layer.provideMerge(Server),
  Layer.provideMerge(
    servicesWith(
      Mails.layer({ baseUrl, wakeAt: () => Effect.void }).pipe(
        Layer.provide(MailServer.mailer())
      )
    )
  ),
  Layer.provideMerge(MailServer.layer),
  Layer.provide(auditWithNames)
);
