/**
 * Реестр голосов: имя каста -> путь к замороженному рефу (или null).
 *
 * Ключ = имя папки `voices/<Id>/` и имя контракта `voices/<Id>/<Id>.mts`.
 * `null` — контракт есть, реф ещё не выбран (дизайн не зафиксирован).
 * Путь резолвит потребитель: `new URL(VOICES[id], import.meta.url)`.
 *
 * Правка руками: после того как дизайн выбран и сохранён как реф,
 * проставить путь `./voices/<Id>/<Id>.wav`.
 */

export const VOICES = {
  "Abelard_Werserian": "./voices/Abelard_Werserian/Abelard_Werserian_ru.wav",
  "Cassia_Orsellio": "./voices/Cassia_Orsellio/Cassia_Orsellio_ru.wav",
  "Edelthrad": "./voices/Edelthrad/Edelthrad_ru.wav",
  "Eogann": "./voices/Eogann/Eogann_ru.wav",
  "Generic_Female_NPC": null,
  "Generic_Male_NPC": null,
  "Heinrix_van_Calox": "./voices/Heinrix_van_Calox/Heinrix_van_Calox_ru.wav",
  "Idira_Tlass": "./voices/Idira_Tlass/Idira_Tlass_ru.wav",
  "Jae_Heydari": "./voices/Jae_Heydari/Jae_Heydari_ru.wav",
  "Kibellah": "./voices/Kibellah/Kibellah_ru.wav",
  "Kunrad_Voigtvir": "./voices/Kunrad_Voigtvir/Kunrad_Voigtvir_ru.wav",
  "Manipulus": "./voices/Manipulus/Manipulus_ru.wav",
  "Marazhai_Aezyrraesh": "./voices/Marazhai_Aezyrraesh/Marazhai_Aezyrraesh_ru.wav",
  "Narrator": "./voices/Narrator/Narrator_ru.wav",
  "Narrator_F": "./voices/Narrator_F/Narrator_F_ru.wav",
  "Pasqal_Haneumann": "./voices/Pasqal_Haneumann/Pasqal_Haneumann_ru.wav",
  "Psyker_NPC": "./voices/Psyker_NPC/Psyker_NPC_ru.wav",
  "Seneschal_NPC": "./voices/Seneschal_NPC/Seneschal_NPC_ru.wav",
  "Sister_Argenta": "./voices/Sister_Argenta/Sister_Argenta_ru.wav",
  "Solomon_Antar": "./voices/Solomon_Antar/Solomon_Antar_ru.wav",
  "Theodora_von_Valancius": "./voices/Theodora_von_Valancius/Theodora_von_Valancius_ru.wav",
  "Trazyn": "./voices/Trazyn/Trazyn_ru.wav",
  "Ulfar": "./voices/Ulfar/Ulfar_ru.wav",
  "Yrliet_Lanaeviss": "./voices/Yrliet_Lanaeviss/Yrliet_Lanaeviss_ru.wav",
} as const;

/** Имя каста = имя папки в `data/casts/voices/`. */
export type Voice = keyof typeof VOICES;

/** Путь рефа относительно `data/casts/` либо null (рефа нет). */
export type VoiceRefPath = (typeof VOICES)[Voice];
