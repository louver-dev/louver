import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";

import { PersonSchema } from "#dashboard/users/changes/change.ts";
import { DownloadData } from "#dashboard/users/data-download/download-data.ts";
import { CreateLink } from "#dashboard/users/password-link/create-link.ts";

/** The dialogs about a user that do their work themselves. */
export const UserDialogSchema = Schema.Literals(["Download", "Link"]);

/** Which dialog opened last, and for whom. A higher `number` opens a new one. */
export const OpenedSchema = Schema.Struct({
  dialog: UserDialogSchema,
  number: Schema.Natural,
  person: Schema.Option(PersonSchema),
});

/** The dialog that somebody `opened` from the menu of a user. */
export const UserDialog = <M>(
  html: Html.H<M>,
  options: {
    /** Where people set a new password. */
    readonly address: string;
    /** The dialog closed after the server said that the account is gone. */
    readonly onLostPerson: () => M;
    readonly opened: typeof OpenedSchema.Type;
  }
) => {
  const { address, onLostPerson, opened } = options;

  return Option.match(opened.person, {
    onNone: () => false as const,
    onSome: (person) => {
      const key = `${opened.number}`;
      const onEmit = { LostPerson: onLostPerson };

      return opened.dialog === "Link"
        ? CreateLink(html, { key, onEmit, props: { address, person } })
        : DownloadData(html, { key, onEmit, props: { person } });
    },
  });
};
