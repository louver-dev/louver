import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import * as HtmlServer from "effect/ui/html/HtmlServer";

import { colors, font } from "./look.ts";

const LetterSchema = Schema.Struct({
  button: Schema.Struct({ href: Schema.String, label: Schema.String }),
  language: Schema.String,
  note: Schema.String,
  paragraphs: Schema.Array(Schema.String),
  subject: Schema.String,
  title: Schema.String,
});

const PictureSchema = Schema.Struct({
  height: Schema.Natural,
  png: Schema.String,
  width: Schema.Natural,
});

const BrandSchema = Schema.Struct({
  logos: Schema.optional(
    Schema.Struct({
      dark: Schema.optional(PictureSchema),
      light: PictureSchema,
    })
  ),
  name: Schema.String,
});

/** Who sends a mail. The `png` of a logo is in Base64, and its size is in pixels. The `light` logo shows on every screen, unless there is another one for `dark` screens. */
export type Brand = typeof BrandSchema.Type;

/** What a mail says. The `note` stands below the button in smaller letters. */
export type Letter = typeof LetterSchema.Type;

const screens = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
.dark { mso-hide: all; }
@media (prefers-color-scheme: dark) {
  table { background-color: ${colors.page.dark} !important; }
  td td { background-color: ${colors.panel.dark} !important; border-color: ${colors.line.dark} !important; }
  h1, p, th { color: ${colors.ink.dark} !important; }
  small { color: ${colors.soft.dark} !important; }
  a { background-color: ${colors.button.dark} !important; color: ${colors.onButton.dark} !important; }
  .light { display: none !important; }
  .dark { display: block !important; }
}`;

const pixelsPerPoint = 2;

const logosOf = ({ logos }: Brand) => {
  if (logos === undefined) {
    return [];
  }

  const { dark, light } = logos;

  return dark === undefined
    ? [{ ...light, id: "logo", theme: "every" }]
    : [
        { ...light, id: "logo", theme: "light" },
        { ...dark, id: "logo-dark", theme: "dark" },
      ];
};

const text = {
  color: colors.ink.light,
  fontFamily: font,
  fontSize: "15px",
  lineHeight: "24px",
  margin: "0 0 20px",
  wordBreak: "break-word",
};

const LetterPage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Letter",
  props: Schema.Struct({ ...LetterSchema.fields, brand: BrandSchema }),
}).make({
  head: ({ props }) => [
    Head.title(props.subject),
    HtmlHead.lang(props.language),
    HtmlHead.style(screens),
  ],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { brand, button, note, paragraphs, title } = html.props;

    const table = html.table.attrs({
      cellpadding: "0",
      cellspacing: "0",
      role: "presentation",
      width: "100%",
    });

    const sender = html.th
      .style({ ...text, fontWeight: "600", padding: "0 0 16px" })
      .children(
        ...Arr.map(logosOf(brand), ({ height, id, theme, width }) =>
          html.img
            .class(theme)
            .attrs({
              alt: "",
              height: String(Math.ceil(height / pixelsPerPoint)),
              src: `cid:${id}@louver`,
              width: String(Math.ceil(width / pixelsPerPoint)),
            })
            .style({
              border: "0",
              display: theme === "dark" ? "none" : "block",
              margin: "0 0 8px",
            })
        ),
        brand.name
      );

    const heading = html.h1
      .style({
        ...text,
        fontSize: "20px",
        fontWeight: "600",
        lineHeight: "28px",
        margin: "0 0 12px",
      })
      .children(title);

    const link = html.a
      .attr("href", button.href)
      .style({
        backgroundColor: colors.button.light,
        borderRadius: "6px",
        color: colors.onButton.light,
        display: "inline-block",
        fontFamily: font,
        fontSize: "15px",
        fontWeight: "500",
        lineHeight: "20px",
        padding: "10px 18px",
        textDecoration: "none",
        wordBreak: "break-word",
      })
      .children(button.label);

    const hint = html.small
      .style({
        ...text,
        color: colors.soft.light,
        display: "block",
        fontSize: "13px",
        lineHeight: "20px",
        margin: "24px 0 0",
      })
      .children(note);

    const panel = html.td
      .style({
        backgroundColor: colors.panel.light,
        border: `1px solid ${colors.line.light}`,
        borderRadius: "10px",
        padding: "32px",
      })
      .children(
        heading,
        ...Arr.map(paragraphs, (paragraph) =>
          html.p.style(text).children(paragraph)
        ),
        link,
        hint
      );

    const letter = table
      .style({ maxWidth: "480px", textAlign: "left" })
      .children(
        html.tbody.children(html.tr.children(sender), html.tr.children(panel))
      );

    return table
      .style({ backgroundColor: colors.page.light })
      .children(
        html.tbody.children(
          html.tr.children(
            html.td
              .attr("align", "center")
              .style({ padding: "40px 16px" })
              .children(letter)
          )
        )
      );
  },
});

const documentOf = ({
  head,
  html,
  htmlAttributes,
}: HtmlServer.Rendered<unknown>) => `<!doctype html>
<html ${htmlAttributes}>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${head}</head>
<body style="margin: 0">${html}</body>
</html>`;

/** Writes the letter as HTML and as text. Both say the same. The logos and the name of `brand` stand above it. */
export const writeLetter = (letter: Letter, brand: Brand) =>
  HtmlServer.renderToHtml(LetterPage, { ...letter, brand }).pipe(
    Effect.map((rendered) => ({
      html: documentOf(rendered),
      pictures: Arr.map(logosOf(brand), ({ id, png }) => ({
        id: `${id}@louver`,
        fileName: `${id}.png`,
        png,
      })),
      sender: brand.name,
      subject: letter.subject,
      text: Arr.join(
        [
          letter.title,
          ...letter.paragraphs,
          `${letter.button.label}:\n${letter.button.href}`,
          letter.note,
        ],
        "\n\n"
      ),
    }))
  );
