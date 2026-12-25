import { describe, expect, it } from "vite-plus/test";

import { acceptedLanguages } from "../src/accept-language.ts";

describe(acceptedLanguages, () => {
  it.for([
    { header: "de-DE,de;q=0.9,en;q=0.8", languages: ["de", "de", "en"] },
    { header: "en;q=0.4, fr ; q=0.8", languages: ["fr", "en"] },
    { header: "de;q=0, en", languages: ["en"] },
    { header: "*, ;;, en;q=x", languages: [] },
    { header: "", languages: [] },
  ])("reads $header", ({ header, languages }) => {
    expect(acceptedLanguages(header)).toStrictEqual(languages);
  });
});
