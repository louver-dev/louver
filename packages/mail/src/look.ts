import * as Record from "effect/Record";

import styles from "@louver/ui/styles.css?raw";

const tokens = {
  button: "primary",
  ink: "ink",
  line: "line",
  onButton: "on-primary",
  page: "page",
  panel: "panel",
  soft: "soft",
};

const colorOf = (token: string) => {
  const [, light = "", dark = ""] =
    new RegExp(
      `--color-${token}: light-dark\\((#[\\da-f]{3,6}), (#[\\da-f]{3,6})\\);`,
      "u"
    ).exec(styles) ?? [];

  return { dark, light };
};

/** The colors of the dashboard, for a light and a dark screen. A mail program knows no `light-dark()`, so each color has both values. */
export const colors = Record.map(tokens, colorOf);

/** The font of the dashboard. Who does not have it installed sees the next one in the list. */
export const font =
  /--font-sans: (?<font>[^;]+);/u.exec(styles)?.groups?.["font"] ?? "";
