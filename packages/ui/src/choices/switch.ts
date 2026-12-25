import type * as Html from "effect/ui/html/Html";
import * as KitSwitch from "effect/ui/kit/Switch";

/** Turns one thing on or off, and works at once. `label` is its name for screen readers. */
export const Switch = <M>(
  html: Html.H<M>,
  options: {
    readonly isOn: boolean;
    readonly label: string;
    readonly onToggle: (isOn: boolean) => M;
  }
) => {
  const { isOn, label, onToggle } = options;

  return KitSwitch.Switch(html, {
    onToggle: ({ checked }) => onToggle(checked),
    props: { checked: isOn },
    view: (parts) =>
      parts
        .root(html.button)
        .attr("aria-label", label)
        .class(
          "relative h-6 w-10 flex-none rounded-full bg-field transition-colors duration-140 after:absolute after:-inset-2.5 data-checked:bg-green motion-reduce:transition-none forced-colors:border forced-colors:data-checked:bg-[Highlight]"
        )
        .children(
          parts
            .thumb(html.span)
            .class(
              "absolute top-0.75 left-0.75 size-4.5 rounded-full bg-[#fff] transition-[translate] duration-140 ease-out data-checked:translate-x-4 motion-reduce:transition-none forced-colors:bg-[ButtonText]"
            )
        ),
  });
};
