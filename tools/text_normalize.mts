/**
 * `text_normalize` — канонический вид текста для сопоставления «что видит игрок» ↔
 * «что записано в mappings».
 *
 * Правила взяты из старого мода один в один (`tools/text_normalize.py`) и совпадают
 * с `NormalizeText` в `runtime/Main.cs` — иначе мод просто не найдёт реплику:
 *
 *   • TMP-теги `<align="center">…</align>` → убрать;
 *   • игровая разметка `{n}`, `{g|…}`, `{mf|a|b}` → убрать;
 *   • внешние кавычки `"…".`, `«…».`, `„…"` → убрать вместе с точкой;
 *   • пробелы → один, по краям обрезать.
 */

const TMP_TAG = /<[^>]*>/g;
const GAME_MARKUP = /\{\/?[a-zA-Z_]+\|[^}]*\}|\{\/?[a-zA-Z_]+\}/g;
const OUTER_QUOTES = /^\s*(["\u00ab\u201c\u201e])([\s\S]*?)([\u00bb\u201d\u201c"])\s*(\.?)\s*$/;
const WS = /\s+/g;

export function normalizeText(text: string | null | undefined): string {
  if (!text) return "";
  let s = text.replace(TMP_TAG, "");
  s = s.replace(GAME_MARKUP, "");
  s = s.replace(OUTER_QUOTES, "$2$4");
  s = s.replace(WS, " ").trim();
  return s;
}

/** Для тестов: две строки «одна и та же реплика» после нормализации. */
export function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  return normalizeText(a) === normalizeText(b);
}
