import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { createInstance } from "i18next";

import { acceptedLanguages } from "./accept-language.ts";
import { formatFor } from "./format.ts";
import { SaveCookie } from "./save-cookie.ts";
import type { Texts, Translation } from "./texts.ts";
import { translatorFor } from "./translator.ts";
import type { Locale } from "./translator.ts";

const writtenIn =
  ({ number }: Locale<string>) =>
  (value: number | string) =>
    Predicate.isNumber(value) ? number(value) : value;

export type { Translation } from "./texts.ts";

const defaultTimeZone = "UTC";

const deviceFormat = new Intl.DateTimeFormat();

/**
 * Binds the texts of an app to Effect UI.
 *
 * `source` has the language that the other texts are typed after. It is also the language of a
 * visitor who asks for none of the languages.
 */
export const make = <
  const T extends Texts,
  S extends string,
  L extends string,
>(options: {
  /** The names of the cookies that keep the language and the time zone of a visitor. */
  readonly cookies: { readonly language: string; readonly timeZone: string };
  readonly source: { readonly language: S; readonly texts: T };
  readonly translations: Readonly<Record<L, Translation<T>>>;
}) => {
  const { cookies, source, translations } = options;

  const languages = [source.language, ...Record.keys(translations)] as const;
  const LanguageSchema = Schema.Literals(languages);

  const areaTexts = <const A extends Texts>(area: {
    readonly source: A;
    readonly translations: Readonly<Record<L, Translation<A>>>;
  }) => {
    const texts = createInstance(
      {
        fallbackLng: source.language,
        initAsync: false,
        interpolation: { escapeValue: false },
        resources: {
          [source.language]: { translation: area.source },
          ...Record.map(area.translations, (translation) => ({ translation })),
        },
      },
      Fn.constVoid
    );

    return (locale: Locale<S | L>) =>
      translatorFor<A, S | L>(locale, (key, values = {}) =>
        texts.getFixedT(locale.language)(key, {
          ...values,
          replace: Record.map(values, writtenIn(locale)),
        })
      );
  };

  const mainTexts = areaTexts({ source: source.texts, translations });

  const isLanguage = Schema.is(LanguageSchema);

  const PreferencesSchema = Schema.Struct({
    language: LanguageSchema,
    timeZone: Schema.String,
  });

  const translator = ({ language, timeZone }: typeof PreferencesSchema.Type) =>
    mainTexts({ ...formatFor(language, timeZone), language, timeZone });

  const Message = UiSchema.TaggedEnum({
    ChangedLanguage: { language: LanguageSchema },
    DetectedTimeZone: { timeZone: Schema.String },
  });

  const Provider = Component.define({
    message: Message,
    model: PreferencesSchema,
    name: "I18n",
    props: PreferencesSchema,
    restore: false,
    shares: {
      receives: ["ChangedLanguage"],
      value: ({ model }) => translator(model),
    },
  }).make({
    init: ({ props }) => props,
    subscriptions: () => [
      Subscription.make(
        "TimeZone",
        Stream.sync(() =>
          Message.DetectedTimeZone({
            timeZone: deviceFormat.resolvedOptions().timeZone,
          })
        )
      ),
    ],
    update: {
      ChangedLanguage: (state, { language }) =>
        state
          .set({ ...state.model, language })
          .run(SaveCookie.make({ name: cookies.language, value: language })),
      DetectedTimeZone: (state, { timeZone }) =>
        timeZone === state.model.timeZone
          ? state.model
          : state
              .evolve({ timeZone })
              .run(
                SaveCookie.make({ name: cookies.timeZone, value: timeZone })
              ),
    },
  });

  const preferencesOf = (request: {
    readonly acceptLanguage: string;
    readonly cookies: Readonly<Record<string, string>>;
  }) => ({
    language: Fn.pipe(
      Record.get(request.cookies, cookies.language),
      Option.filter(isLanguage),
      Option.orElse(() =>
        Arr.findFirst(acceptedLanguages(request.acceptLanguage), (language) =>
          Option.liftPredicate(language, isLanguage)
        )
      ),
      Option.getOrElse(() => source.language)
    ),
    timeZone: Fn.pipe(
      Record.get(request.cookies, cookies.timeZone),
      Option.filter((name) => Option.isSome(DateTime.zoneMakeNamed(name))),
      Option.getOrElse(() => defaultTimeZone)
    ),
  });

  return {
    LanguageSchema,
    Message,
    PreferencesSchema,
    Provider,
    areaTexts,
    preferencesOf,
    translator,
  };
};
