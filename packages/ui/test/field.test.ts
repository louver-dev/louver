import { describe, it } from "@effect/vitest";
import { PasswordField, TextField } from "@louver/ui/field";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  ChangedName: { name: Schema.String },
  ChangedPassword: { password: Schema.Redacted(Schema.String) },
  ToggledPassword: { isShown: Schema.Boolean },
});

const Account = Html.component({
  message: Message,
  model: Schema.Struct({
    isShown: Schema.Boolean,
    name: Schema.String,
    password: Schema.Redacted(Schema.String),
  }),
  name: "Account",
}).make({
  init: () => ({ isShown: false, name: "", password: Redacted.make("") }),
  update: {
    ChangedName: (state, { name }) => state.evolve({ name }),
    ChangedPassword: (state, { password }) => state.evolve({ password }),
    ToggledPassword: (state, { isShown }) => state.evolve({ isShown }),
  },
  view: (html, { isShown, name, password }) =>
    html.div(
      TextField(html, {
        error: name === "" ? "Enter a name" : undefined,
        key: "name",
        label: "Name",
        onUpdate: (value) => Message.ChangedName({ name: value }),
        value: name,
      }),
      PasswordField(html, {
        isShown,
        hideLabel: "Hide password",
        hint: "at least 12 characters",
        key: "password",
        label: "Password",
        onShow: (shown) => Message.ToggledPassword({ isShown: shown }),
        onUpdate: (value) => Message.ChangedPassword({ password: value }),
        showLabel: "Show password",
        value: password,
      })
    ),
});

const name = HtmlLocator.role("textbox", { name: "Name" });
const password = HtmlLocator.label("Password");

describe(TextField, () => {
  it.effect("names its error at the input until the value is right", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Account, {});

      scene
        .expect(name)
        .toHaveAttribute("aria-invalid", "true")
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Enter a name")
        .type(name, "Mira")
        .expect(name)
        .toHaveValue("Mira")
        .expect(name)
        .toHaveAttribute("aria-invalid", "false")
        .expect(HtmlLocator.role("alert"))
        .toBeAbsent();
    })
  );
});

describe(PasswordField, () => {
  it.effect("reads its hint after its name", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Account, {});

      scene
        .expect(password)
        .toHaveAccessibleName("Password")
        .expect(password)
        .toHaveAttribute("aria-describedby", /-description$/u);
    })
  );

  it.effect("shows and hides what is typed", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Account, {});

      scene
        .type(password, "summer light on the wall")
        .expect(password)
        .toHaveAttribute("type", "password")
        .click(HtmlLocator.role("button", { name: "Show password" }))
        .expect(password)
        .toHaveAttribute("type", "text")
        .expect(password)
        .toHaveValue("summer light on the wall")
        .click(HtmlLocator.role("button", { name: "Hide password" }))
        .expect(password)
        .toHaveAttribute("type", "password");
    })
  );
});
