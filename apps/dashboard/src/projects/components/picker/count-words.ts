/** What the list of a picker says about its rows. */
export interface PickerWords {
  readonly all: (count: number) => string;
  readonly hits: (found: {
    readonly count: number;
    readonly shown: string;
  }) => string;
  readonly mostShown: (rows: string) => string;
  readonly noHits: (query: string) => string;
  readonly none: string;
}

const empty = { count: 0, rows: "", shown: "" };

/** What the list of a picker says about the number of its rows, from the texts of an area. */
export const countWords = (
  text: (
    key: "count" | "countOf" | "mostShown",
    values: {
      readonly count: number;
      readonly rows: string;
      readonly shown: string;
    }
  ) => string
) =>
  ({
    all: (count) => text("count", { ...empty, count }),
    hits: (found) => text("countOf", { ...empty, ...found }),
    mostShown: (rows) => text("mostShown", { ...empty, rows }),
  }) satisfies Partial<PickerWords>;
