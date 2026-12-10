/**
 * Сгенерировано: node tools/catalog_speakers.mts
 * Источник: tmp/build/corpus.jsonl (поле speaker). Руками не править.
 *
 * Спикеров: 27. Фраз всего: 51409.
 */

/** Каждый спикер, который реально встречается в каталоге. */
export const SPEAKERS = [
  "Generic Male NPC",
  "narrator",
  "Generic Female NPC",
  "Cassia Orsellio",
  "Jae Heydari",
  "Kibellah",
  "Yrliet Lanaeviss",
  "Solomon Antar",
  "Idira Tlass",
  "Marazhai Aezyrraesh",
  "Abelard Werserian",
  "Sister Argenta",
  "Heinrix van Calox",
  "Pasqal Haneumann",
  "Ulfar",
  "Eogann",
  "Manipulus",
  "Theodora von Valancius",
  "Kunrad Voigtvir",
  "Trazyn",
  "Edelthrad",
  "Seneschal (NPC)",
  "Marazhai",
  "Psyker (NPC)",
  "Хор",
  "Solomon",
  "Narrator",
] as const;

export type Speaker = (typeof SPEAKERS)[number];

/** Сколько частей реплик приходится на спикера (для отчётов и приоритетов). */
export const SPEAKER_PARTS: Readonly<Record<Speaker, number>> = {
  "Generic Male NPC": 24520,
  "narrator": 16850,
  "Generic Female NPC": 1336,
  "Cassia Orsellio": 927,
  "Jae Heydari": 876,
  "Kibellah": 811,
  "Yrliet Lanaeviss": 748,
  "Solomon Antar": 701,
  "Idira Tlass": 680,
  "Marazhai Aezyrraesh": 636,
  "Abelard Werserian": 620,
  "Sister Argenta": 504,
  "Heinrix van Calox": 494,
  "Pasqal Haneumann": 476,
  "Ulfar": 402,
  "Eogann": 251,
  "Manipulus": 223,
  "Theodora von Valancius": 125,
  "Kunrad Voigtvir": 70,
  "Trazyn": 66,
  "Edelthrad": 50,
  "Seneschal (NPC)": 23,
  "Marazhai": 6,
  "Psyker (NPC)": 5,
  "Хор": 4,
  "Solomon": 3,
  "Narrator": 2,
};
