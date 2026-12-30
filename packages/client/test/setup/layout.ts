import { Flag } from "@louver/client";

const isLayout = (value: unknown): value is { readonly columns: number } =>
  typeof value === "object" && value !== null && "columns" in value;

/** A flag with an object as its value, and with a schema that checks it. */
export const layout = Flag.make("layout", {
  default: { columns: 1 },
  schema: {
    "~standard": {
      validate: (value) =>
        isLayout(value)
          ? { value: { columns: value.columns } }
          : { issues: [{ message: "not a layout" }] },
    },
  },
});
