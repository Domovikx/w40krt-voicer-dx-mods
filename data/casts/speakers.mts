/**
 * Сгенерировано: node tools/catalog_speakers.mts
 * Источник: data/catalog/*.yaml (поле parts[].speaker). Руками не править.
 *
 * Спикеров: 28. Фраз всего: 54343.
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
  "Seneschal (NPC)",
  "Theodora von Valancius",
  "Kunrad Voigtvir",
  "Trazyn",
  "Edelthrad",
  "Narrator",
  "Psyker (NPC)",
  "Marazhai",
  "Smuggler",
  "Хор",
  "Solomon",
] as const;

export type Speaker = (typeof SPEAKERS)[number];

/** Сколько частей реплик приходится на спикера (для отчётов и приоритетов). */
export const SPEAKER_PARTS: Readonly<Record<Speaker, number>> = {
  "Generic Male NPC": 27138,
  "narrator": 16909,
  "Generic Female NPC": 1336,
  "Cassia Orsellio": 955,
  "Jae Heydari": 878,
  "Kibellah": 815,
  "Yrliet Lanaeviss": 759,
  "Solomon Antar": 701,
  "Idira Tlass": 681,
  "Marazhai Aezyrraesh": 647,
  "Abelard Werserian": 621,
  "Sister Argenta": 513,
  "Heinrix van Calox": 496,
  "Pasqal Haneumann": 481,
  "Ulfar": 402,
  "Eogann": 251,
  "Manipulus": 223,
  "Seneschal (NPC)": 153,
  "Theodora von Valancius": 141,
  "Kunrad Voigtvir": 77,
  "Trazyn": 73,
  "Edelthrad": 50,
  "Narrator": 15,
  "Psyker (NPC)": 9,
  "Marazhai": 6,
  "Smuggler": 6,
  "Хор": 4,
  "Solomon": 3,
};
