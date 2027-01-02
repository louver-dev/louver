import type { AttributeCondition } from "#dashboard/flag-config/editable/condition.ts";

/** What the apps of a project describe: each type alone, two types of one attribute, and values of which some look like numbers. */
export const known = [
  { attribute: "seats", kind: "team", types: ["number"], values: [] },
  { attribute: "country", kind: "user", types: ["text"], values: [] },
  { attribute: "level", kind: "user", types: [], values: ["1", "2"] },
  { attribute: "plan", kind: "user", types: [], values: ["free", "pro"] },
  { attribute: "seats", kind: "user", types: ["number"], values: [] },
  { attribute: "size", kind: "user", types: ["number", "text"], values: [] },
  { attribute: "trial", kind: "user", types: ["boolean"], values: [] },
] as const;

/** A condition about an attribute of a user. */
export const aboutUser = (written: Partial<AttributeCondition>) => ({
  attribute: "plan",
  kind: "user",
  negate: false,
  operator: "in" as const,
  text: "",
  type: "attribute" as const,
  ...written,
});
