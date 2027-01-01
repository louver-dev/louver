import { LogoSchema, logoLimits } from "@louver/contracts/mail/brand";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as HtmlFiles from "effect/ui/html/HtmlFiles";

const pngAddress = "data:image/png;base64,";
const nextSmaller = 1.5;
const mostTries = 8;

const decode = Schema.decodeUnknownOption(LogoSchema);

const loadImage = Effect.fnUntraced(function* (address: string) {
  const image = new Image();

  image.src = address;

  yield* Effect.promise(() => image.decode());

  return image;
});

const draw = (image: HTMLImageElement, scale: number) => {
  const canvas = document.createElement("canvas");

  canvas.width = Math.max(1, Math.floor(image.naturalWidth * scale));

  canvas.height = Math.max(1, Math.floor(image.naturalHeight * scale));

  const context = canvas.getContext("2d");

  if (context !== null) {
    context.imageSmoothingQuality = "high";
  }

  context?.drawImage(image, 0, 0, canvas.width, canvas.height);

  return Str.slice(pngAddress.length)(canvas.toDataURL("image/png"));
};

const redraw = (image: HTMLImageElement, isDrawing: boolean) => {
  const fit = Math.min(
    logoLimits.width / image.naturalWidth,
    logoLimits.height / image.naturalHeight
  );

  const largest = isDrawing ? fit : Math.min(1, fit);

  return Fn.pipe(
    Arr.makeBy(mostTries, (step) => largest / nextSmaller ** step),
    Arr.findFirst((scale) => decode(draw(image, scale)))
  );
};

/** Draws a picture again as a PNG that fits into a mail. So nothing else from the file goes to the server, for example no script of an SVG and no place of a photo. The answer is `None` if the browser cannot show the file as a picture. */
export const ReadLogo = Command.make(
  "mails/ReadLogo",
  { args: { file: Schema.instanceOf(File) }, mode: "switch" },
  ({ file }) =>
    HtmlFiles.readAsDataUrl(file).pipe(
      Effect.flatMap(loadImage),
      Effect.map((image) => redraw(image, file.type === "image/svg+xml")),
      Effect.catchDefect(() => Effect.succeedNone),
      Effect.option,
      Effect.map(Option.flatten)
    )
);
