import * as Arr from "effect/Array";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";
import { encodeQR } from "qr";

const quietZone = 4;

const rowPath = (row: readonly boolean[], top: number) =>
  Arr.join(
    Arr.map(row, (isDark, left) => (isDark ? `M${left} ${top}h1v1h-1z` : "")),
    ""
  );

/**
 * A QR code of `text`, for a phone that reads it from the screen. It stays black on white in the
 * dark, because many cameras need that. `label` is its name for screen readers. Also show the text
 * in a form that a person can type or copy. Pass a secret as `Redacted`.
 */
export const QrCode = <M>(
  html: Html.H<M>,
  options: {
    readonly label: string;
    readonly text: Redacted.Redacted | string;
  }
) => {
  const { label, text } = options;

  const rows = encodeQR(
    Str.isString(text) ? text : Redacted.value(text),
    "raw",
    { border: quietZone, ecc: "low" }
  );

  return html.svg
    .attrs({
      "aria-label": label,
      role: "img",
      "shape-rendering": "crispEdges",
      viewBox: `0 0 ${rows.length} ${rows.length}`,
    })
    .class("block size-48 rounded-md")
    .children(
      html.rect.attrs({ fill: "white", height: "100%", width: "100%" }),
      html.path
        .attr(
          "d",
          Arr.join(
            Arr.map(rows, (row, top) => rowPath(row, top)),
            ""
          )
        )
        .attr("fill", "black")
    );
};
