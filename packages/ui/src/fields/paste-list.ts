import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Str from "effect/String";

const manyLines = 500;

const inOneLine = (
  { selectionEnd, selectionStart, value }: HTMLTextAreaElement,
  lines: string,
  read: (text: string) => readonly unknown[]
) => {
  const line = Str.replaceAll(/[\n\r]+/gu, ", ")(lines);

  const readWith = (pasted: string) =>
    read(
      `${Str.slice(0, selectionStart)(value)}${pasted}${Str.slice(selectionEnd)(value)}`
    );

  return Option.liftPredicate(
    line,
    () =>
      Str.split(lines, /\r\n|\n|\r/u).length >= manyLines &&
      Equal.equals(readWith(line), readWith(lines))
  );
};

const endUndoStep = (field: HTMLTextAreaElement) => {
  field.setSelectionRange(field.selectionStart, field.selectionEnd);
};

const paste = (field: HTMLTextAreaElement, line: string) => {
  endUndoStep(field);

  const isPasted = field.ownerDocument.execCommand("insertText", false, line);

  endUndoStep(field);

  if (field.selectionEnd === field.value.length) {
    field.scrollTop = field.scrollHeight;
  }

  return isPasted;
};

/**
 * Lets a `field` for a list, where commas and lines separate the values, take many pasted lines as
 * one line with commas. Chromium needs seconds for tens of thousands of lines, and a moment for the
 * same text in one line. The lines stay when `read` finds other values with commas, as after a quote
 * that ends at a line.
 */
export const pasteAsList = (
  field: HTMLTextAreaElement,
  read: (text: string) => readonly unknown[]
) => {
  field.addEventListener("beforeinput", (event) => {
    const { data, inputType } = event;

    if (
      event.defaultPrevented ||
      inputType !== "insertFromPaste" ||
      data === null
    ) {
      return;
    }

    const line = inOneLine(field, data, read);

    if (Option.isSome(line) && paste(field, line.value)) {
      event.preventDefault();
    }
  });
};
