import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";

/** Sends the message when a person presses `/`, Command K or Control K, which lead to the search of a page. */
export const searchShortcuts = <M>(message: M) =>
  HtmlSubscription.shortcuts([
    { message, key: "/" },
    { message, key: "k", mod: true, whileTyping: true },
  ]);
