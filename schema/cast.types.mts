/**
 * Голоса проекта. Контракт повторяет подход TSSR (`casts/cast.types.mts`),
 * но с поправкой на наши замеры 2026-12-07:
 *  - «грязь» даёт ПРОМПТ, а не настройки: `guttural / gravelly / warm low`
 *    дают шипение (hfRatio 0.23–0.28), `composed / clear` — чисто (0.07);
 *  - рабочая точка — cfg 2.0, 10 шагов; cfg 2.5 и 20 шагов чистоту не дают;
 *  - поэтому `designEn` описывает человека по-деловому, без «хрипа» и «рёва».
 */

import type { Bcp47, CharacterId, Hertz, RelPath, Seconds, Sha256, VoiceLanguage } from "./common.types.mts";

/** Движок синтеза: оба локальные, оба Apache-2.0. */
export type TtsEngine = "voxcpm2" | "qwen3-tts";

/** Параметры генерации, проверенные на нашем железе. */
export interface TtsParams {
  readonly cfg: number;
  readonly steps: number;
  readonly seed?: number;
}

/** Замороженный референс: делает голос стабильным между репликами. */
/** Голос пула: референс + id архетипа (`npc_m_young`), чтобы назначать NPC. */
export interface PoolVoiceRef extends VoiceRef {
  /** Архетип: `npc_m_young`, `npc_f_elder` и т.п. */
  readonly id: string;
  /**
   * Чистить ЭТОТ голос пула денойзером (перебивает `CastContract.denoise`).
   * Нужно потому, что голоса пула выбираются по отдельности: у одного чистый
   * реф, у другого — запись из игры с шумом.
   */
  readonly denoise?: boolean;
}

export interface VoiceRef {
  /** Путь к WAV относительно репозитория. */
  readonly path: RelPath;
  /** Расшифровка рефа (нужна для режимов с ICL, у нас — опционально). */
  readonly text?: string;
  readonly sr: Hertz;
  readonly seconds: Seconds;
  readonly sha256?: Sha256;
}

/**
 * Обработка звука — по умолчанию ВЫКЛЮЧЕНА (решение владельца 2026-12-07:
 * «такие постобработки не надо, нужны чистые примеры»). Поле существует,
 * чтобы точечно включить эффект (шлем, эхо трюма), а не как обязательный шаг.
 */
export interface VoiceFx {
  readonly enabled: boolean;
  readonly pitchSemitones?: number;
  readonly formantRatio?: number;
  readonly driveDb?: number;
  readonly breath?: number;
  readonly reverb?: { readonly room: number; readonly wet: number };
}

/**
 * Возраст — параметр голоса. «adult» бесполезен: 20 и 60 звучат по-разному,
 * и движок это понимает («a man in his forties»). Поэтому — десятилетия + оценка
 * в годах, если она осмысленна (у некрона/друкхари — «ageless»).
 */
export type AgeBucket =
  | "teens"
  | "twenties"
  | "thirties"
  | "forties"
  | "fifties"
  | "sixties"
  | "centuries"
  | "millennia"
  | "ageless";

export interface AgeProfile {
  /** Десятилетие жизни — то, что слышно в голосе. */
  readonly bucket: AgeBucket;
  /** Нижняя граница оценки, лет (включительно). У «ageless» не указывается. */
  readonly from?: number;
  /** Верхняя граница оценки, лет (включительно). */
  readonly to?: number;
  /** Как это звучит в промпте (EN): «in his late fifties». */
  readonly describedEn: string;
  /** На чём основана оценка: вики, реплики, арт. */
  readonly basis: string;
}

/**
 * Три слоя промпта по официальному гайду VoxCPM2 («A Voice Chef's Guide»):
 *   Basic — кто (пол, возраст, роль), Textured — какой голос (тембр, высота),
 *   Presentation — как подаёт (эмоция, темп, сценарий).
 * Пишутся ПО-АНГЛИЙСКИ: движок принимает именно текст, а не метрики.
 */
export interface PromptLayers {
  /** Кто: роль без пола/возраста (они приходят из полей выше). */
  readonly roleEn: string;
  readonly textured: string;
  readonly presentation: string;
}

/** Черты, из которых собирается описание голоса для модели. */
export interface VoiceTraits {
  /** Высота: низкая / средняя / высокая. */
  readonly pitch: "low" | "mid" | "high";
  /** Темп: медленный / размеренный / быстрый. */
  readonly tempo: "slow" | "measured" | "brisk";
  /** Текстура голоса коротко: «сухой», «бархатный», «плоский», «с присвистом». */
  readonly timbre: string;
  /** Базовая манера: «спокойная власть», «лихорадочная», «насмешливая». */
  readonly manner: string;
}

/**
 * Профиль персонажа — то, что нужно ДО генерации: роль, возрастная полоса,
 * происхождение (влияет на акцент) и черты голоса.
 *
 * `status`:
 *  • `"verified"` — внешний источник (вики) именно про этого персонажа;
 *  • `"draft"` — источник не найден или он про другое, нужен ресёрч;
 *  • `"pool"` — массовка/рассказчик: конкретного персонажа нет по определению.
 */
export interface CastProfile {
  readonly role: string;
  readonly age: AgeProfile;
  readonly origin?: string;
  /** Черты для ревью человеком (RU). */
  readonly traits: VoiceTraits;
  /** Готовый промпт для движка (EN, три слоя). Это вход генератора. */
  readonly prompt: PromptLayers;
  readonly sources: readonly string[];
  readonly status: "verified" | "draft" | "pool";
}

/** Контракт голоса одного персонажа: `data/casts/voices/<CharacterId>/<CharacterId>.mts`. */
export interface CastContract {
  /** Имя каста = имя папки = имя файла рефа `<name>.wav`. */
  readonly name: string;
  readonly gender: "M" | "F" | "?";
  readonly profile: CastProfile;
  /**
   * 3–5 фраз для прослушивания голоса (нейтральная, вопрос, эмоция, длинная).
   * Берутся из реальных реплик каталога: `node tools/audition_pick.mts`.
   */
  readonly audition: readonly string[];
  /**
   * Альтернативные референсы, сохранённые для сравнения (не используются
   * в генерации). Пример: Pasqal — старый реф оставлен рядом с новым.
   */
  readonly refsAlt?: Partial<Record<VoiceLanguage, VoiceRef>>;
  /**
   * Пул массовки: НЕСКОЛЬКО голосов на один каст. Иначе 27 тыс. реплик
   * звучат одним человеком. Распределение — по `poolStrategy`.
   */
  readonly poolRefs?: readonly PoolVoiceRef[];
  /** Как выбирать голос реплики: `guid-hash` — стабильный хеш GUID. */
  readonly poolStrategy?: "guid-hash";
  readonly engine: TtsEngine;
  readonly params: TtsParams;
  /**
   * Чистить референс денойзером (ZipEnhancer) перед клонированием.
   *
   * По умолчанию ВЫКЛЮЧЕНО: сгенерированные рефы и так чистые, а денойзер
   * срезает верх тембра (у Паскаля центроид 1611 → 1313 Гц). Включать только
   * осознанно, по результату прослушивания A/B «с / без» (см. docs/CASTING.md).
   */
  readonly denoise?: boolean;
  /**
   * Замороженные референсы ПО ЯЗЫКАМ: голос проектируется из одного описания,
   * но фиксируется отдельно для каждого языка озвучки (тембр между языками
   * не переносится — это разные генерации).
   */
  readonly refs?: Partial<Record<VoiceLanguage, VoiceRef>>;
  readonly fx?: VoiceFx;
}
