import type { CatalogTemplate } from "../../../schema/catalog.types.mts";

/**
 * Шаблон каталога (pot): Environment_Descriptions
 *
 * Здесь ОБЩЕЕ для всех языков: спикеры, решения (voicing, note,
 * speakerOverride, emotion, reviewSpeaker) и текст БАЗОВОГО языка (en) —
 * он же источник pot. Тексты остальных языков — в data/catalog/<lang>/
 * Отличия конкретного языка — в data/catalog/<lang>/Environment_Descriptions.mts.
 *
 * Сгенерировано: node tools/catalog_pot.mts --lang ru
 */
export const Environment_Descriptions: CatalogTemplate = {
  cast: "Environment_Descriptions",
  phrases: [
    {
      guid: "7a4156e5-b698-4ed2-aa6f-83c63197a062",
      voicing: "on",
      parts: [
        {
          speaker: "narrator",
          en: "A massive conference table, obviously crafted from real wood — a resource of incredible value aboard a voidship.",
          emotion: null,
        },
      ],
    },
    {
      guid: "f6c6482f-4b30-4b8a-9fda-bf831e038861",
      voicing: "on",
      parts: [
        {
          speaker: "narrator",
          en: "A candlelit altar with a copy of the 2,348th volume of the Lex Imperialis, the codex of the sacred laws of the Imperium.",
          emotion: null,
        },
      ],
    },
  ],
};
