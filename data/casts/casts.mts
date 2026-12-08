/**
 * Карта «спикер каталога → голос».
 *
 * Спикеров в каталоге может быть больше, чем голосов: массовка сходится в
 * Generic-пул, `narrator` и `Narrator` — один и тот же рассказчик (разнобой в
 * данных), иноязычные вставки — без голоса. Это РУКОПИСНЫЙ модуль: его правит
 * человек, инструменты только читают и рапортуют.
 *
 * Компилятор гарантирует:
 *  - `Record<Speaker, Voice | null>` — выпавший спикер и лишний ключ = ошибка;
 *  - значения типизированы `Voice`, опечатка в имени каста не пройдёт.
 *
 * `null` — осознанно без голоса (например, хор фан-литании вне мода).
 */

import type { Voice } from "./voices.mts";
import type { Speaker } from "./speakers.mts";

export const SPEAKER_VOICE: Readonly<Record<Speaker, Voice | null>> = {
  // Рассказчик: в данных встречается и `narrator`, и `Narrator`.
  // По умолчанию — мужской (как в оригинальной игре), но есть и женский каст
  // `Narrator_F` (тот же профиль, другой голос): его генерим отдельно, чтобы
  // выбрать по прослушиванию. Переключение = поменять значение здесь.
  narrator: "Narrator",
  Narrator: "Narrator",

  // именной каст: голос совпадает с персонажем
  "Abelard Werserian": "Abelard_Werserian",
  "Cassia Orsellio": "Cassia_Orsellio",
  "Heinrix van Calox": "Heinrix_van_Calox",
  "Idira Tlass": "Idira_Tlass",
  "Jae Heydari": "Jae_Heydari",
  Kibellah: "Kibellah",
  "Kunrad Voigtvir": "Kunrad_Voigtvir",
  Manipulus: "Manipulus",
  "Marazhai Aezyrraesh": "Marazhai_Aezyrraesh",
  // краткая форма в данных (оверрайды) — тот же персонаж
  Marazhai: "Marazhai_Aezyrraesh",
  "Pasqal Haneumann": "Pasqal_Haneumann",
  "Sister Argenta": "Sister_Argenta",
  "Solomon Antar": "Solomon_Antar",
  Solomon: "Solomon_Antar",
  "Theodora von Valancius": "Theodora_von_Valancius",
  Trazyn: "Trazyn",
  Ulfar: "Ulfar",
  "Yrliet Lanaeviss": "Yrliet_Lanaeviss",
  Eogann: "Eogann",

  // пулы массовки
  "Generic Male NPC": "Generic_Male_NPC",
  "Generic Female NPC": "Generic_Female_NPC",
  "Seneschal (NPC)": "Seneschal_NPC",
  "Psyker (NPC)": "Psyker_NPC",
  // «Smuggler» — ролевой алиас Джай в именах Wwise-ивентов
  // (Companions_Smugler_02.. → Jae Heydari). Это НЕ отдельный персонаж:
  // 179 её фраз были разложены в отдельный файл старой маршрутизацией.
  Smuggler: "Jae_Heydari",

  // без голоса: Эдельтрад появляется в чужих фразах, своего каталога нет;
  // «Хор» — фан-литания, в мод не входит (см. .gitignore)
  Edelthrad: null,
  Хор: null,
};
