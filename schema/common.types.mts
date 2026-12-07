/**
 * Общие примитивы домена (стиль как в TSSR: `casts/cast.types.mts`).
 *
 * Значимые скаляры — брендированные типы, а не «просто string/number»:
 * компилятор не даст перепутать GUID с путём, а секунды с герцами.
 * Валидация — функцией-стражем на границе (после разбора чужого файла),
 * а не «по всему коду».
 */

export type Brand<T, B extends string> = T & { readonly __brand: B };

/** GUID реплики из игры: `000e97aa-...` (нижний регистр, 8-4-4-4-12). */
export type Guid = Brand<string, "Guid">;

/** Идентификатор персонажа: `Kunrad_Voigtvir` = имя файла каталога и папки голоса. */
export type CharacterId = Brand<string, "CharacterId">;

/**
 * Имя спикера, как оно приходит из каталога/игры: `Kunrad Voigtvir`, `narrator`.
 * Без бренда: значения приходят из сгенерированных данных (литералы), а бренд
 * на литерале не проходит tsc. Смысл несёт имя поля.
 */
export type SpeakerName = string;

/**
 * Относительный путь внутри репозитория (прямые слэши, без `..`).
 * Без бренда: пути и хеши живут в исходниках-литералах (контракты, реестры),
 * где бренд не проходит tsc. Проверка — `asRelPath()`/`isSha256()` на границе.
 */
export type RelPath = string;

/** SHA-256 в нижнем регистре hex. */
export type Sha256 = string;

/**
 * Числовые величины НЕ брендируем (решение 2026-12-07, по образцу TSSR):
 * бренд на number ломает обычную арифметику и присваивание литералов из
 * сгенерированных данных, а пользы почти нет — единицы заданы именем поля
 * (`seconds`, `sr`, `bytes`) и JSDoc. Бренды оставлены там, где реально
 * путаются значения: GUID, идентификаторы, пути, хеши, время.
 */
export type Seconds = number;
export type Hertz = number;
export type Bytes = number;
export type Decibels = number;
/**
 * ISO-8601 с таймзоной: `2026-12-07T09:20:00Z`.
 * Без бренда: значения приходят из сгенерированных модулей (литералы).
 */
export type IsoDateTime = string;

/** Язык в нотации игры: `ruRU`, `enGB`. */
export type GameLanguage = "ruRU" | "enGB" | "deDE" | "frFR" | "esES" | "zhCN" | "jaJP" | "trTR";

/** Язык IETF для моделей: `ru`, `en`. */
export type Bcp47 = Brand<string, "Bcp47">;

/**
 * Языки озвучки — ровно те, для которых игра везёт ТЕКСТ
 * (проверено 2026-12-07: 8 локалей по 77 691 строке, наборы GUID идентичны).
 * Официальная озвучка у игры одна — английская, поэтому ИИ-озвучка нужна
 * каждому из этих языков (см. docs/I18N.md).
 */
export type VoiceLanguage = "ru" | "en" | "de" | "fr" | "es" | "ja" | "zh" | "tr";

/** Язык игры (папка/файл) → язык озвучки. */
export const GAME_LANG_TO_VOICE: Readonly<Record<GameLanguage, VoiceLanguage>> = {
  ruRU: "ru",
  enGB: "en",
  deDE: "de",
  frFR: "fr",
  esES: "es",
  jaJP: "ja",
  zhCN: "zh",
  trTR: "tr",
};

/** Обратное отображение: язык озвучки → файл локализации игры. */
export const VOICE_LANG_TO_GAME: Readonly<Record<VoiceLanguage, string>> = {
  ru: "ruRU",
  en: "enGB",
  de: "deDE",
  fr: "frFR",
  es: "esES",
  ja: "jaJP",
  zh: "zhCN",
  tr: "trTR",
};

/** Язык игры → язык модели (для промптов и нормализации). */
export const GAME_TO_BCP47: Readonly<Record<GameLanguage, string>> = {
  ruRU: "ru",
  enGB: "en",
  deDE: "de",
  frFR: "fr",
  esES: "es",
  zhCN: "zh",
  jaJP: "ja",
  trTR: "tr",
};

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CHARACTER_RE = /^[A-Z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/;
const SHA_RE = /^[0-9a-f]{64}$/;

export const isGuid = (value: string): value is Guid => GUID_RE.test(value);
export const isCharacterId = (value: string): value is CharacterId => CHARACTER_RE.test(value);
export const isSha256 = (value: string): value is Sha256 => SHA_RE.test(value);

/** Падение с внятным сообщением вместо «undefined is not a function» через 200 строк. */
export function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** Приведение «сырого» значения с проверкой (граница доверия: файл, stdin, ответ шима). */
export function asGuid(value: string): Guid {
  invariant(isGuid(value), `не GUID: ${value}`);
  return value as Guid;
}

export function asCharacterId(value: string): CharacterId {
  invariant(isCharacterId(value), `не CharacterId: ${value}`);
  return value as CharacterId;
}

export function asSpeakerName(value: string): SpeakerName {
  invariant(value.trim().length > 0, "пустое имя спикера");
  return value as SpeakerName;
}

export function asRelPath(value: string): RelPath {
  invariant(!value.startsWith("/") && !value.includes(".."), `не относительный путь: ${value}`);
  return value as RelPath;
}

export const seconds = (value: number): Seconds => value as Seconds;
export const hertz = (value: number): Hertz => value as Hertz;
export const bytes = (value: number): Bytes => value as Bytes;
