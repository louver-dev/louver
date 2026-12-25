import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";

import { drawings } from "./drawings.ts";

const bladeStops = [
  ["--blade-1", "0"],
  ["--blade-2", ".055"],
  ["--blade-3", ".25"],
  ["--blade-4", ".68"],
  ["--blade-5", ".905"],
  ["--lip-1", ".915"],
  ["--lip-2", ".945"],
  ["--lip-3", ".965"],
  ["--lip-4", "1"],
] as const;

const skyStops = [
  ["--sky-top", "0"],
  ["--sky-middle", ".5"],
] as const;

const sunStops = [
  ["--sun", ".08"],
  ["--sun-edge", ".4"],
  ["--sun-edge", "1", "0"],
] as const;

const lightStops = [
  ["--glow", "0", "0"],
  ["--glow", ".06", ".8"],
  ["--slit", ".065"],
  ["--slit", ".105"],
  ["--spill", ".115"],
  ["--glow", "1", "0"],
] as const;

const sideStops = [
  ["--side-light", ".24", ".12"],
  ["--side-shadow", ".6", "0"],
  ["--side-shadow", "1", ".22"],
] as const;

const cordStops = [
  ["--lip-4", "0"],
  ["--lip-2", ".4"],
  ["--lip-3", ".68"],
  ["--lip-4", "1"],
] as const;

/** What the window shows. */
export const LouverStateSchema = Schema.Literals([
  "error",
  "loading",
  "missing",
  "open",
]);

const Definition = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Louver",
  props: Schema.Struct({
    size: Schema.Literals(["page", "window"]),
    state: LouverStateSchema,
  }),
});

const stops = Definition.fragment(
  (
    html,
    colors: readonly (readonly [
      color: string,
      offset: string,
      opacity?: string,
    ])[]
  ) =>
    Arr.map(colors, ([color, offset, opacity]) =>
      html.stop.attrs({
        offset,
        "stop-color": `var(${color})`,
        "stop-opacity": opacity,
      })
    )
);

const view = Definition.view((html) => {
  const { size, state } = html.props;
  const { blade, cords, height, light, pull, width } = drawings[size];

  const paint = (name: string) => `url(#${html.id(name)})`;
  const area = `M0 0h${width}v${height}H0z`;
  const gapTop = blade.top + blade.gap * blade.step;
  const gapEnd = gapTop + blade.height;

  return html.svg
    .class("louver")
    .attrs({
      "aria-hidden": "true",
      "data-size": size,
      "data-state": state,
      preserveAspectRatio:
        size === "window" ? "xMaxYMid slice" : "xMaxYMin slice",
      viewBox: `0 0 ${width} ${height}`,
    })
    .children(
      html.defs.children(
        html.linearGradient
          .id(html.id("blade"))
          .attrs({ x2: "0", y2: "1" })
          .children(stops(html, bladeStops)),
        html.linearGradient
          .id(html.id("sky"))
          .attrs({ x2: "0", y2: "1" })
          .children(stops(html, skyStops)),
        html.radialGradient
          .id(html.id("sun"))
          .attrs({ cx: ".74", cy: ".42" })
          .attr("r", ".46")
          .children(stops(html, sunStops)),
        html.linearGradient
          .id(html.id("light"))
          .attrs({ x2: "0", y2: "1" })
          .children(stops(html, lightStops)),
        html.linearGradient
          .id(html.id("side"))
          .children(stops(html, sideStops)),
        html.linearGradient.id(html.id("cord")).children(stops(html, cordStops))
      ),
      html.path.class("louver-room").attr("d", area),
      html.g
        .class("louver-sky")
        .children(
          html.path.attr("d", area).attr("fill", paint("sky")),
          html.path.attr("d", area).attr("fill", paint("sun")),
          html.path.class("louver-cords").attr("d", cords)
        ),
      html.g.attr("fill", paint("blade")).children(
        Arr.makeBy(blade.count, (index) =>
          html.rect
            .class("louver-blade", index === blade.gap && "louver-gone")
            .attrs({
              height: `${blade.height}`,
              width: `${blade.width}`,
            })
            .attr("x", `${blade.left}`)
            .attr("y", `${blade.top + index * blade.step}`)
        )
      ),
      html.path
        .class("louver-side")
        .attr(
          "d",
          `M0 0h${width}v${gapTop}H0zM0 ${gapEnd}h${width}v${height}H0z`
        )
        .attr("fill", paint("side")),
      html.path
        .class("louver-side louver-gone")
        .attr("d", `M0 ${gapTop}h${width}v${blade.height}H0z`)
        .attr("fill", paint("side")),
      html.path.class("louver-shade").attr("d", area),
      html.rect
        .class("louver-spill")
        .attrs({
          fill: paint("light"),
          height: `${light.height}`,
          width: `${width}`,
        })
        .attr("y", `${light.top + blade.gap * blade.step}`),
      html.g
        .class("louver-lights")
        .attr("fill", paint("light"))
        .children(
          Arr.makeBy(light.count, (index) =>
            html.rect
              .class("louver-light")
              .attrs({
                height: `${light.height}`,
                width: `${width}`,
              })
              .attr("y", `${light.top + index * blade.step}`)
          )
        ),
      html.g
        .class("louver-pull")
        .attr("fill", paint("cord"))
        .children(
          html.path.attr("d", pull.cord),
          html.path.attr("d", pull.weight),
          html.path.class("louver-seam").attr("d", pull.seam)
        )
    );
});

/**
 * The window of Louver with its blades. It fills the element around it and screen readers skip it,
 * so say the same in a text beside it.
 *
 * `missing` has a gap where a blade should be, `loading` lets light walk from slit to slit, `error`
 * is a blind that slipped, and `open` turns the blades until the window is gone. Every state changes
 * into every other one, also halfway. `window` is for the whole window, `page` for a part of a page.
 */
export const Louver = Definition.make({
  init: () => ({}),
  update: (state) => state.model,
  view,
});
