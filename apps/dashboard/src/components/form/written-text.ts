import {
  maxDescriptionLength,
  maxNameLength,
} from "@louver/contracts/new-text";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const decodeEmail = Schema.decodeOption(EmailSchema);

/** Whether a person wrote nothing, or only spaces. */
export const isBlank = (text: string) => Str.isEmpty(Str.trim(text));

/** Whether a person wrote an email that the server takes. */
export const isEmail = (text: string) => Option.isSome(decodeEmail(text));

/** The rules for a field with a name, for `Validation.make`. */
export const nameRules = {
  isEmpty: isBlank,
  required: "nameMissing",
  rules: [
    [(name: string) => Str.trim(name).length <= maxNameLength, "nameTooLong"],
  ],
} as const;

/** Whether a description is as short as the server wants it. */
export const isShortDescription = (text: string) =>
  text.length <= maxDescriptionLength;
