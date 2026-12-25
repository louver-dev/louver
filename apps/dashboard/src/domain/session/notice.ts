import * as Schema from "effect/Schema";

/** What the sign-in says first: the person has a new password, or their session ended while they worked. */
export const NoticeSchema = Schema.Literals(["password-saved", "session-over"]);
