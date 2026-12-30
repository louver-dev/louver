import type * as Html from "effect/ui/html/Html";

import { FocusNext } from "./focus-next.ts";

/**
 * The title of a page. When it takes the place of another one, it gets the focus: after a page
 * change, or when the page says that something is gone.
 */
export const PageHeading = <M>(html: Html.H<M>) =>
  html.h1.attr("tabindex", "-1").onMount(FocusNext());
