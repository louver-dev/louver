import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

const shown = new WeakMap<object, View.Children<unknown>>();

const place = <M>(html: Html.H<M>) => html.span;

const isShownIn = <M>(
  popup: View.Content<M>,
  content: View.Children<unknown> | undefined
): content is View.Children<M, never> =>
  content !== undefined && shown.get(popup) === content;

/**
 * The content of a popup. While the popup closes, this is what it showed last, whatever `draw` says:
 * the caller often empties a form at the same time, and the person must not see that. Call it in the
 * `view` of the kit part, on each render. It forgets the content once the popup is out of sight.
 */
export const popupContent = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  popup: { readonly mounted: boolean; readonly open: boolean },
  draw: () => C
) => {
  const instance = html.lazy(place);
  const last = shown.get(instance);

  if (!popup.mounted) {
    shown.delete(instance);

    return [];
  }

  if (!popup.open && isShownIn(instance, last)) {
    return last;
  }

  const content = draw();

  shown.set(instance, content);

  return content;
};
