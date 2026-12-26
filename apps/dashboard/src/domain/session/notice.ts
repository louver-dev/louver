import * as Schema from "effect/Schema";

/** What the sign-in says first: the person removed their own account, has a new password, or their session ended while they worked. */
export const NoticeSchema = Schema.Literals([
  "account-removed",
  "password-saved",
  "session-over",
]);
