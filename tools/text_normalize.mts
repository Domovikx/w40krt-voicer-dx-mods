/**
 * `text_normalize` — канонический вид текста для сопоставления «что видит игрок» ↔
 * «что записано в mappings».
 *
 * Правила взяты из старого мода один в один (`tools/text_normalize.py`) и совпадают
 * с `NormalizeText` в `runtime/Main.cs` — иначе мод просто не найдёт реплику:
 *
 *   • TMP-теги `<align="center">…</align>` → убрать;
 *   • игровая разметка `{n}`, `{g|…}`, `{d|…}` → убрать (служебное);
 *   • подстановки `{mf|муж|жен}`, `{rt_mf|…}`, `{nc|вариант|вариант}` → ПОДСТАВИТЬ
 *     первую форму (это произносимые слова, вырезать их нельзя);
 *   • внешние кавычки `"…".`, `«…».`, `„…"` → убрать вместе с точкой;
 *   • пробелы → один, по краям обрезать.
 */

const TMP_TAG = /<[^>]*>/g;
const GAME_GROUP = /\{([^}]*)\}/g;

/**
 * Что даёт одна группа разметки: подстановку (текст внутри) или ничего (служебное).
 * То же правило, что в `crates/dxv-corpus/src/lib.rs::resolve_group` — иначе ключ
 * в mappings не совпадёт с текстом, который видит игра.
 */
function resolveGroup(inner: string, lang: string): string {
  if (inner.startsWith("/")) return ""; // закрывающий тег {/g}
  // Имя игрока и кличка питомца — произносимые слова; для озвучки заглушки
  // (решение владельца 2026-12-09), как в `crates/dxv-corpus::resolve_group`.
  if (inner === "name" || inner === "rt_name") {
    if (lang === "ru") return "Кэп";
    if (lang === "zh") return "舰长";
    if (lang === "ja") return "艦長";
    return "Cap";
  }
  if (inner === "petname") {
    if (lang === "ru") return "Пет";
    if (lang === "zh") return "宠物";
    if (lang === "ja") return "ペット";
    return "Pet";
  }
  const bar = inner.indexOf("|");
  if (bar < 0) return ""; // {n}, {i}, {br} — служебное
  const name = inner.slice(0, bar);
  const args = inner.slice(bar + 1);
  switch (name) {
    case "mf":
    case "rt_mf":
      return args.split("|")[0] ?? ""; // первая форма — мужская
    case "nc":
      return args.split("|")[0] ?? ""; // условная наррация: первый вариант
    default:
      return ""; // {g|…}, {d|…}, {uip|…} — содержимое служебное
  }
}
const OUTER_QUOTES = /^\s*(["\u00ab\u201c\u201e])([\s\S]*?)([\u00bb\u201d\u201c"])\s*(\.?)\s*$/;
const WS = /\s+/g;

export function normalizeText(text: string | null | undefined, lang = "ru"): string {
  if (!text) return "";
  let s = text.replace(TMP_TAG, "");
  s = s.replace(GAME_GROUP, (_match, inner: string) => resolveGroup(inner, lang));
  // Порядок как в моде: сначала префикс спикера, потом внешние кавычки.
  s = stripRuntimePrefix(s);
  s = s.replace(OUTER_QUOTES, "$2$4");
  s = s.replace(WS, " ").trim();
  return s;
}

/** Для тестов: две строки «одна и та же реплика» после нормализации. */
export function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  return normalizeText(a) === normalizeText(b);
}

/**
 * Годится ли текст как ключ поиска в игре.
 *
 * Отсекаем пунктуацию без букв (`.` , `"".`, `?`) и огрызки короче трёх букв:
 * такой ключ совпадёт с любой точкой на экране и проиграет случайный файл
 * (аудит 2026-12-09: 47 частей без букв, 683 ключа вели к 2+ файлам).
 */
export function isUsableKey(text: string): boolean {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return letters >= 3;
}

/**
 * Снятие префикса спикера — ЗЕРКАЛО `runtime/Main.cs::normSpeakerPrefix`.
 *
 * Игра присылает барки как `Кунрад Войгтвир: "…"`. Правило узкое намеренно:
 * снимаем только формат «Имя: "реплика"» (до 60 символов, кавычка сразу после
 * двоеточия). Широкое `^[^:]+:` резало любую фразу с двоеточием — 1 367 фраз
 * теряли ключ (аудит 2026-12-09).
 */
export function stripRuntimePrefix(text: string): string {
  return text.replace(/^[^:\r\n]{1,60}:\s*(?=["«„“])/, "");
}
