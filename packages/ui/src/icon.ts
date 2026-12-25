import type * as Html from "effect/ui/html/Html";

const drawings = {
  assistant:
    "M10 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5Z",
  check: "m4.5 10.5 3.7 3.7 7.3-8.2",
  close: "m5.5 5.5 9 9m0-9-9 9",
  copy: "M9 7.5h5A1.5 1.5 0 0 1 15.5 9v5a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 14V9A1.5 1.5 0 0 1 9 7.5ZM12.5 7.5V6A1.5 1.5 0 0 0 11 4.5H6A1.5 1.5 0 0 0 4.5 6v5A1.5 1.5 0 0 0 6 12.5h1.5",
  down: "m5.5 8 4.5 4.5L14.5 8",
  eye: "M2.5 10S5.4 4.5 10 4.5s7.5 5.5 7.5 5.5-2.9 5.5-7.5 5.5S2.5 10 2.5 10ZM12.25 10a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z",
  "eye-off":
    "M2.5 10S5.4 4.5 10 4.5s7.5 5.5 7.5 5.5-2.9 5.5-7.5 5.5S2.5 10 2.5 10ZM12.25 10a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0ZM3.5 3.5l13 13",
  filter: "M3.5 6h13M6 10h8M8.5 14h3",
  flag: "M5 17V3.75M5 4.25h9.5l-2 3.25 2 3.25H5",
  log: "M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM10 6.25V10l2.75 1.75",
  menu: "M3.5 6h13M3.5 10h13M3.5 14h13",
  moon: "M16 11.7A6.5 6.5 0 0 1 8.3 4a6.5 6.5 0 1 0 7.7 7.7Z",
  person:
    "M12.75 7a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0ZM4.75 16c.6-2.7 2.6-4.25 5.25-4.25S14.65 13.3 15.25 16",
  rows: "M4 5.5h12M7 10h9M7 14.5h9",
  search:
    "M13.75 9a4.75 4.75 0 1 1-9.5 0 4.75 4.75 0 0 1 9.5 0ZM12.6 12.6l3.4 3.4",
  segment:
    "M10.5 7A2.75 2.75 0 1 1 5 7a2.75 2.75 0 0 1 5.5 0ZM2.75 16c.5-2.7 2.4-4.25 5-4.25s4.5 1.55 5 4.25M12.5 4.5a2.75 2.75 0 0 1 0 5M14.75 12.25c1.35.7 2.2 1.95 2.5 3.75",
  plus: "M10 4.5v11M4.5 10h11",
  settings:
    "M3.5 6.5h6M13.5 6.5h3M3.5 13.5h3M10.5 13.5h6M13.5 6.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM10.5 13.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  "sign-out":
    "M8 4.5H5.5A1.5 1.5 0 0 0 4 6v8a1.5 1.5 0 0 0 1.5 1.5H8M12.5 13.5 16 10l-3.5-3.5M16 10H8",
  sort: "m6.5 8 3.5-3.5L13.5 8M6.5 12l3.5 3.5 3.5-3.5",
  sun: "M13.25 10a3.25 3.25 0 1 1-6.5 0 3.25 3.25 0 0 1 6.5 0ZM10 3v1.5M10 15.5V17M3 10h1.5M15.5 10H17M5.05 5.05l1.06 1.06M13.9 13.9l1.05 1.05M5.05 14.95l1.06-1.06M13.9 6.1l1.05-1.05",
  up: "m5.5 12 4.5-4.5 4.5 4.5",
  users:
    "M5.5 4.5h9a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM9.25 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM5.5 12.75c.4-1 1.2-1.5 2.25-1.5s1.85.5 2.25 1.5M12 8.5h2M12 11.5h2",
};

/** The name of an icon. */
export type IconName = keyof typeof drawings;

/**
 * An icon in the color of the text around it. Screen readers skip it, so give the
 * control around it a text or a label.
 */
export const Icon = <M>(html: Html.H<M>, name: IconName) =>
  html.svg
    .class("size-4.5 flex-none")
    .attrs({
      "aria-hidden": "true",
      fill: "none",
      stroke: "currentColor",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "stroke-width": "1.6",
      viewBox: "0 0 20 20",
    })
    .children(html.path.attr("d", drawings[name]));
