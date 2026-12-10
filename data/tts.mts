/**
 * TTS-контракт: ЕДИНСТВЕННЫЙ источник правды о том, что получает движок.
 *
 * Факты взяты из официального README модели (`models/VoxCPM2/README.md`,
 * 2026-12-09) — не из головы. Всё, что мы делаем, обязано соответствовать
 * этому файлу, иначе получаем рассинхрон «каталог сказал одно, движок понял
 * другое». Тесты в `data/tts.test.mts` держат соответствие.
 *
 * ── Что говорит документ ────────────────────────────────────────────────────
 * 1. Формат входа: описание голоса — В СКОБКАХ В НАЧАЛЕ текста:
 *        "(A young woman, gentle and sweet voice)Hello, welcome!"
 * 2. Voice design (без референса) — в скобках описание голоса.
 * 3. Клонирование (с референсом) — в скобках СТИЛЬ:
 *        "(slightly faster, cheerful tone)This is a cloned voice..."
 * 4. Языковой тег не нужен: язык определяется по тексту (30 языков).
 * 5. Выход 48 кГц; референс принимается 16 кГц.
 * 6. Максимальная длина последовательности — 8192 токена.
 * 7. Нестабильность возможна на «very long or highly expressive inputs».
 * 8. Результат нестабилен между прогонами: документ сам советует 1–3 дубля.
 *
 * ── Наше решение (отступление от п.3, зафиксировано осознанно) ──────────────
 * Мы клонируем, но в скобках даём ПОЛНОЕ описание личности, а не короткий
 * стиль. Проверено A/B на 23 кастах (docs/PROMPT_GUIDE.md): без описания
 * получается «построе прочтение», с описанием — принято владельцем на слух.
 * Отступление записано здесь, а не «по памяти»: если A/B на короткий стиль
 * покажет лучше — меняем ОДНУ функцию ниже, и весь пайплайн едет за ней.
 */

export const TTS_ENGINE = {
  id: "voxcpm2",
  outputRate: 48_000,
  referenceRateAccepted: 16_000,
  maxSequenceTokens: 8_192,
  vramGb: 8,
  /** RTF на RTX 4090 по документу. */
  rtf4090: 0.3,
  /** Документ: результат плавает между прогонами, 1–3 дубля рекомендованы. */
  recommendedTakes: { min: 1, max: 3 },
} as const;

/** Параметры генерации, зафиксированные замерами (не «на глаз»). */
export const TTS_PARAMS = {
  cfgValue: 2.0,
  inferenceTimesteps: 10,
} as const;

/**
 * Бюджет описания. Документ прямо предупреждает про нестабильность на «very
 * long» входах; замеры показали, что рабочие описания у нас 90–170 символов.
 * 220 — предел с запасом, дальше режем и это видно тестом.
 */
export const DESCRIPTION_LIMIT = 220;

/**
 * Предел числа перечислений через запятую. Не «2–3 прилагательных» из гайда —
 * это про характерные слова, а не про сегменты: в описании их законно несколько
 * (кто, роль, текстура, подача, хвост чистоты). По факту у нас 8–9; 10 — предел,
 * после которого управление действительно размывается (Marazhai/Trazyn = 9).
 */
export const DESCRIPTION_MAX_SEGMENTS = 10;

/** Слова, которые в описании дают шипение/«грязь» (проверено замерами). */
export const FORBIDDEN_IN_DESCRIPTION: readonly string[] = [
  "gravelly",
  "raspy",
  "harsh",
  "whispery",
];

export interface TtsComposeInput {
  /** Описание голоса (роль + текстура + подача) — английское. */
  readonly description: string;
  /** Текст реплики (уже очищенный для модели). */
  readonly text: string;
  /**
   * Опциональная подача. По контракту роли НЕ заменяет: склеивается через
   * запятую. `null`/`undefined` — модель получает только описание.
   */
  readonly emotion?: string | null;
}

/** Описание с учётом эмоции: `описание` или `описание, эмоция`. */
export function descriptionWithEmotion(description: string, emotion?: string | null): string {
  const base = description.trim().replace(/\.$/, "");
  const extra = (emotion ?? "").trim().replace(/^,|,$/g, "");
  return extra ? `${base}, ${extra}` : base;
}

/**
 * Собрать payload ровно как ждёт движок: `(описание)текст`.
 * Это единственное место, где склеиваются скобки — воркер их не добавляет.
 */
export function composeTtsPayload(input: TtsComposeInput): string {
  const description = descriptionWithEmotion(input.description, input.emotion);
  return `(${description})${input.text}`;
}

/** Нарушения контракта в описании: пустой список — всё в порядке. */
export function validateDescription(description: string): string[] {
  const problems: string[] = [];
  const value = description.trim();
  if (value.length === 0) problems.push("описание пустое");
  if (value.length > DESCRIPTION_LIMIT) problems.push(`длина ${value.length} > ${DESCRIPTION_LIMIT}`);
  if (/\d/.test(value)) problems.push("цифры и метрики (движок их не читает)");
  if (/[()]/.test(value)) problems.push("скобки (движок примет их за начало payload)");
  if (/[\r\n]/.test(value)) problems.push("перевод строки");
  if (/[а-яё]/i.test(value)) problems.push("кириллица (описание должно быть английским)");
  const lower = value.toLowerCase();
  for (const bad of FORBIDDEN_IN_DESCRIPTION) {
    if (lower.includes(bad)) problems.push(`запрещённое слово «${bad}»`);
  }
  if (value.split(",").length > DESCRIPTION_MAX_SEGMENTS) {
    problems.push(`перечислений ${value.split(",").length} > ${DESCRIPTION_MAX_SEGMENTS} (управление размывается)`);
  }
  return problems;
}
