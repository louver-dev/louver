import { describe, it } from "@effect/vitest";
import {
  PasswordField,
  SelectField,
  TextAreaField,
  TextField,
} from "@louver/ui/field";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as UiSchema from "effect/ui/UiSchema";

const SizeSchema = Schema.Literals(["small", "large"]);

const Message = UiSchema.TaggedEnum({
  ChangedName: { name: Schema.String },
  ChangedPassword: { password: Schema.Redacted(Schema.String) },
  PickedSize: { size: SizeSchema },
  ToggledPassword: { isShown: Schema.Boolean },
});

const Account = Html.component({
  message: Message,
  model: Schema.Struct({
    isShown: Schema.Boolean,
    name: Schema.String,
    password: Schema.Redacted(Schema.String),
    size: SizeSchema,
  }),
  name: "Account",
}).make({
  init: () => ({
    isShown: false,
    name: "",
    password: Redacted.make(""),
    size: "small",
  }),
  update: {
    ChangedName: (state, { name }) => state.evolve({ name }),
    ChangedPassword: (state, { password }) => state.evolve({ password }),
    PickedSize: (state, { size }) => state.evolve({ size }),
    ToggledPassword: (state, { isShown }) => state.evolve({ isShown }),
  },
  view: (html, { isShown, name, password, size }) =>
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
      }),
      TextAreaField(html, {
        key: "note",
        label: "About you",
        note: name === "Mira" ? "Mira is taken" : "",
        onUpdate: (value) => Message.ChangedName({ name: value }),
        value: name,
      }),
      SelectField(html, {
        items: [
          { label: "Small", value: "small" },
          { label: "Large", value: "large" },
        ],
        key: "size",
        label: "Size",
        onPick: (picked) => Message.PickedSize({ size: picked }),
        value: size,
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
        .toHaveAttribute("aria-invalid", false)
        .expect(HtmlLocator.role("alert"))
        .toBeAbsent();
    })
  );
});

describe(TextAreaField, () => {
  it.effect("has an empty status before its note comes", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Account, {});
      const status = HtmlLocator.role("status");

      scene
        .expect(status)
        .toHaveText("")
        .type(name, "Mira")
        .expect(status)
        .toHaveText("Mira is taken");
    })
  );
});

describe(PasswordField, () => {
  it.effect(
    "reads its hint after its name, and shows and hides what is typed",
    () =>
      Effect.gen(function* () {
        const scene = yield* HtmlScene.make(Account, {});

        scene
          .expect(password)
          .toHaveAccessibleName("Password")
          .expect(password)
          .toHaveAttribute("aria-describedby", /-description$/u)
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

describe(SelectField, () => {
  it.effect("reports the value of the picked item", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Account, {});
      const size = HtmlLocator.role("combobox", { name: "Size" });

      scene
        .expect(size)
        .toHaveValue("small")
        .change(size, "large")
        .expect(size)
        .toHaveValue("large");
    })
  );
});
