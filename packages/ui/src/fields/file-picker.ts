import type * as ByteSize from "effect/ByteSize";
import type * as Html from "effect/ui/html/Html";
import type * as KitButton from "effect/ui/kit/Button";
import * as FileDrop from "effect/ui/kit/FileDrop";
import type * as View from "effect/ui/View";

/** Why a `FilePicker` does not take what the person dropped or picked. */
export const RefusalSchema = FileDrop.FileDropRejectReason;

/**
 * A place that takes one file, dropped or picked. `accept` are its types, such as `image/*`.
 *
 * `children` gets the part of the button that opens the files, for `Button`:
 * `Button(html, { element: open }).children("Choose picture")`. A file of another type, a file
 * that is larger than `maxSize`, or more than one file causes `onRefuse`. With `isDisabled` it takes
 * no file.
 */
export const FilePicker = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly accept: readonly string[];
    readonly children: (open: KitButton.ButtonElement<M>) => C;
    readonly isDisabled?: boolean | undefined;
    readonly maxSize: ByteSize.ByteSize;
    readonly onPick: (file: File) => M;
    readonly onRefuse: (reason: typeof RefusalSchema.Type) => M;
  }
) =>
  FileDrop.FileDrop(html, {
    onEmit: {
      Picked: ({ files: [file] }) =>
        file === undefined ? undefined : options.onPick(file),
      Rejected: ({ reason }) => options.onRefuse(reason),
    },
    props: {
      accept: options.accept,
      disabled: options.isDisabled,
      maxSize: options.maxSize,
    },
    view: (drop) =>
      drop
        .root(html.div)
        .class(
          "rounded-lg outline-2 outline-offset-4 outline-transparent data-drag-over:outline-ink"
        )
        .children(options.children(drop.trigger(html.button))),
  });
