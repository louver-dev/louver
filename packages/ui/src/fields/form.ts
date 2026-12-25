import type * as Html from "effect/ui/html/Html";
import * as KitForm from "effect/ui/kit/Form";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

/**
 * A form. After a submit that leaves an invalid field, it puts the focus into the first one.
 *
 * Leave `name` off the inputs, because the values live in the caller.
 */
export const Form = <M, C extends View.Children<M>, R = never>(
  html: Html.H<M>,
  options: {
    readonly children: C;
    /** The form element to draw, for a ref: `html.form.ref(SignInForm)`. */
    readonly element?:
      | Html.Element<M, R, Html.EventsOf<"form">, HTMLFormElement, "form">
      | undefined;
    readonly onSubmit: M;
  }
) =>
  KitForm.Form(html, {
    onEmit: { Submitted: () => options.onSubmit },
    view: (form) =>
      form.root(options.element ?? html.form).children(options.children),
  });

/** Puts the focus into the first invalid field of the form, for an error that the server found after the submit. */
export const focusInvalid = (form: Renderer.Ref<HTMLFormElement>) =>
  KitForm.FormFocusInvalid.make({ ref: form });
