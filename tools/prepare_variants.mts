/**
 * `prepare_variants` — варианты промпта для ОДНОГО каста.
 *
 * Зачем: кастинг «все сразу» провалился по качеству. Правильный порядок —
 * добиться одного хорошего голоса, и только потом масштабировать.
 * Поэтому здесь: один персонаж × несколько ФОРМУЛИРОВОК промпта × 2 фразы.
 *
 * Два режима:
 *   1) варианты формулировок — node tools/prepare_variants.mts --cast X
 *   2) дубли победившего промпта — node tools/prepare_variants.mts --cast X --winner v1_short --takes 5
 *
 * Второй режим нужен потому, что движок при одном и том же промпте каждый раз
 * выдаёт немного другого «актёра»: выбираем лучший дубль и замораживаем его
 * как референс каста.
 * Выход:  data/build/tts-variants.json (мост) + печать вариантов
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { CONTRACTS } from "../data/casts/contracts.mts";
import { AUDITION_LINES } from "../data/casts/audition.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
const OUT = join(ROOT, "data", "build", "tts-variants.json");

/**
 * Шесть формулировок строятся ОТ КАСТА (пол, возраст, роль, черты), а не
 * хардкодом под одного персонажа. Разница принципиальная: длина, наличие роли,
 * количество прилагательных, «литературность».
 */
function buildVariants(contract: (typeof CONTRACTS)[keyof typeof CONTRACTS]) {
  const gender = contract.gender === "F" ? "woman" : "man";
  const article = /^[aeiou]/i.test(gender) ? "an" : "a";
  const who = `${article} ${gender} ${contract.profile.age.describedEn}`;
  const role = contract.profile.prompt.roleEn;
  const textured = contract.profile.prompt.textured;
  const presentation = contract.profile.prompt.presentation;
  return [
    {
      id: "v1_short",
      label: "минимальный: пол/возраст/характер",
      prompt: `${who.charAt(0).toUpperCase()}${who.slice(1)}, calm and authoritative, clear articulation.`,
    },
    {
      id: "v2_role",
      label: "как в карточке (роль + тембр + подача)",
      prompt: `${who.charAt(0).toUpperCase()}${who.slice(1)}, ${role}, ${textured}, ${presentation}, clear articulation, natural delivery.`,
    },
    {
      id: "v3_role_only",
      label: "только роль, без прилагательных",
      prompt: `${who.charAt(0).toUpperCase()}${who.slice(1)}, ${role}, clear articulation.`,
    },
    {
      id: "v4_rich",
      label: "больше прилагательных (проверяем перебор)",
      prompt: `${who.charAt(0).toUpperCase()}${who.slice(1)}, ${role}, ${textured}, ${presentation}, distinct character, clear articulation, natural delivery.`,
    },
    {
      id: "v5_noage",
      label: "без возраста: только характер",
      prompt: `A ${gender} voice, ${textured}, ${presentation}, clear articulation, natural delivery.`,
    },
    {
      id: "v6_minimal_texture",
      label: "минимум текстуры",
      prompt: `${who.charAt(0).toUpperCase()}${who.slice(1)}, clear articulation, natural delivery.`,
    },
  ];
}

const VARIANTS_ABELARD: { id: string; label: string; prompt: string }[] = [
  {
    id: "v1_short",
    label: "минимальный: только пол/возраст/характер",
    prompt: "A man in his late fifties, calm and authoritative, clear articulation.",
  },
  {
    id: "v2_role",
    label: "с ролью (как сейчас в карточке)",
    prompt:
      "A man in his late fifties, seneschal of a noble house, low-pitched with a dry, military timbre, measured and composed, restrained authority, clear articulation, natural delivery.",
  },
  {
    id: "v3_officer",
    label: "через роль без должности: опытный офицер",
    prompt:
      "An experienced military officer in his late fifties, low-pitched, steady and dry, measured speech, restrained authority.",
  },
  {
    id: "v4_deep",
    label: "акцент на глубину голоса",
    prompt: "An elderly man with a deep, resonant voice, slow and deliberate, dry timbre, measured pace.",
  },
  {
    id: "v5_noage",
    label: "без возраста: только характер",
    prompt: "A male voice, low-pitched, calm, firm, clear and measured, natural delivery.",
  },
  {
    id: "v6_warm",
    label: "тёплый наставник (проверяем альтернативу)",
    prompt: "A warm baritone of a seasoned officer, unhurried and firm, clear articulation, natural delivery.",
  },
];

function main(argv: readonly string[]): number {
  const castIndex = argv.indexOf("--cast");
  const castId = castIndex !== -1 ? argv[castIndex + 1] : "Abelard_Werserian";
  const contract = CONTRACTS[castId as keyof typeof CONTRACTS];
  if (!contract) {
    console.error(`нет каста ${castId}`);
    return 2;
  }
  const VARIANTS = buildVariants(contract);

  // Режим «клон + стиль»: голос из референса, а промпт задаёт только манеру.
  const cloneStyleIndex = argv.indexOf("--clone-style");
  if (cloneStyleIndex !== -1) {
    const spec = argv[cloneStyleIndex + 1];
    if (!spec) {
      console.error("нужен файл вида <ref.wav>|<json со стилями>");
      return 2;
    }
    const [refPath, jsonPath, takesArg] = spec.split("|");
    const styles = JSON.parse(readFileSync(jsonPath as string, "utf8")) as { id: string; label: string; prompt: string }[];
    const repeat = Number(takesArg ?? 1) || 1;
    const line = AUDITION_LINES.find((l) => l.id === "neutral");
    if (!line) return 2;
    const jobs = styles.flatMap((style) =>
      Array.from({ length: repeat }, (_, t) => ({
        id: `${castId}__${style.id}__t${t + 1}`,
        cast: castId,
        kind: "clone-style" as const,
        text: line.text,
        prompt: style.prompt,
        label: style.label,
        refPath,
        engine: contract.engine,
        cfg: contract.params.cfg,
        steps: contract.params.steps,
        outPath: `tmp/one-voice/${castId}/${style.id}__t${t + 1}.wav`,
      })),
    );
    mkdirSync(join(ROOT, "data", "build"), { recursive: true });
    writeFileSync(OUT, JSON.stringify(jobs, null, 1), "utf8");
    console.log(`каст: ${contract.name}, стилей ${styles.length} × дублей ${repeat} = ${jobs.length}`);
    return 0;
  }

  // Режим своих формулировок: --custom <json> (массив {id,label,prompt}).
  const customIndex = argv.indexOf("--custom");
  if (customIndex !== -1) {
    const file = argv[customIndex + 1];
    if (!file) {
      console.error("нужен путь к JSON со списком промптов");
      return 2;
    }
    const list = JSON.parse(readFileSync(file, "utf8")) as { id: string; label: string; prompt: string }[];
    const line = AUDITION_LINES.find((l) => l.id === "neutral");
    if (!line) return 2;
    const takesIndex2 = argv.indexOf("--takes");
    const repeat = takesIndex2 !== -1 ? Math.max(1, Number(argv[takesIndex2 + 1])) : 1;
    const jobs = list.flatMap((c) => Array.from({ length: repeat }, (_, t) => ({
      id: `${castId}__${c.id}__t${t + 1}`,
      take: t + 1,
      cast: castId,
      kind: "custom" as const,
      text: line.text,
      prompt: c.prompt,
      label: c.label,
      engine: contract.engine,
      cfg: contract.params.cfg,
      steps: contract.params.steps,
      outPath: `tmp/one-voice/${castId}/${c.id}__take${t + 1}.wav`,
    })));
    mkdirSync(join(ROOT, "data", "build"), { recursive: true });
    writeFileSync(OUT, JSON.stringify(jobs, null, 1), "utf8");
    console.log(`каст: ${contract.name}, заданий: ${jobs.length} (промптов ${list.length} × дублей ${repeat})`);
    return 0;
  }

  // Режим проверки ВОЗРАСТА: один и тот же характер, разные формулировки возраста.
  if (argv.includes("--age-test")) {
    const age = contract.profile.age;
    const gender = contract.gender === "F" ? "woman" : "man";
    const pronoun = contract.gender === "F" ? "her" : "his";
    const decadeWord = age.bucket === "centuries" || age.bucket === "millennia" || age.bucket === "ageless" ? "" : age.bucket;
    const mid = age.from && age.to ? Math.round((age.from + age.to) / 2) : undefined;
    const tail = "calm and authoritative, clear articulation";
    const cases = [
      { id: "a1_baseline", label: "baseline: описательная фраза", prompt: `A ${gender} ${age.describedEn}, ${tail}.` },
      ...(mid ? [{ id: "a2_number", label: "точный возраст числом", prompt: `A ${mid}-year-old ${gender}, ${tail}.` }] : []),
      ...(decadeWord ? [{ id: "a3_decade", label: "десятилетие словами", prompt: `A ${gender} in ${pronoun} ${decadeWord}, ${tail}.` }] : []),
      { id: "a4_old", label: "«старый» + weathered", prompt: `An old ${gender} with a weathered, aged voice, ${tail}.` },
      { id: "a5_senior", label: "«senior» + frail", prompt: `A senior ${gender}, ${age.describedEn}, slightly frail voice, ${tail}.` },
      { id: "a6_tired", label: "«усталый, сухой» вместо возраста", prompt: `A ${gender} with a tired, dry voice, ${tail}.` },
    ];
    const line = AUDITION_LINES.find((l) => l.id === "neutral");
    if (!line) return 2;
    const jobs = cases.map((c) => ({
      id: `${castId}__${c.id}__neutral`,
      cast: castId,
      kind: "age-test" as const,
      text: line.text,
      prompt: c.prompt,
      label: c.label,
      engine: contract.engine,
      cfg: contract.params.cfg,
      steps: contract.params.steps,
      outPath: `tmp/one-voice/${castId}/${c.id}__neutral.wav`,
    }));
    mkdirSync(join(ROOT, "data", "build"), { recursive: true });
    writeFileSync(OUT, JSON.stringify(jobs, null, 1), "utf8");
    console.log(`каст: ${contract.name}`);
    for (const c of cases) console.log(`  ${c.id.padEnd(12)} ${c.label}`);
    console.log(`
заданий: ${jobs.length}`);
    return 0;
  }

  // Режим клонирования: все тестовые фразы каста с замороженным референсом.
  if (argv.includes("--clone")) {
    const lang = argv[argv.indexOf("--clone") + 1] || "ru";
    const ref = contract.refs?.[lang as "ru"];
    if (!ref) {
      console.error(`у каста нет референса ${lang} — сначала freeze_ref`);
      return 2;
    }
    const jobs = [
      ...AUDITION_LINES.map((line) => ({
        id: `${castId}__clone__shared__${line.id}`,
        text: line.text,
        kind: "clone" as const,
        // Префикс НЕ добавляем: замер 2026-12-07 показал, что стиль
        // «natural delivery» quality не улучшает (r2: 0.033 против 0.032),
        // а на части дублей добавляет артефакты.
        prompt: "",
        refPath: ref.path,
        engine: contract.engine,
        cfg: contract.params.cfg,
        steps: contract.params.steps,
        outPath: `tmp/one-voice/${castId}/clone__shared__${line.id}.wav`,
      })),
      ...contract.audition.map((text, index) => ({
        id: `${castId}__clone__own__${index + 1}`,
        text,
        kind: "clone" as const,
        prompt: "",
        refPath: ref.path,
        engine: contract.engine,
        cfg: contract.params.cfg,
        steps: contract.params.steps,
        outPath: `tmp/one-voice/${castId}/clone__own__${index + 1}.wav`,
      })),
    ].map((job) => ({ ...job, cast: castId, label: "клон" }));
    mkdirSync(join(ROOT, "data", "build"), { recursive: true });
    writeFileSync(OUT, JSON.stringify(jobs, null, 1), "utf8");
    console.log(`каст: ${contract.name}, референс: ${ref.path} (${ref.seconds} с)`);
    console.log(`заданий клонирования: ${jobs.length} → ${OUT}`);
    return 0;
  }

  // Режим дублей: один промпт, N повторов.
  const winnerIndex = argv.indexOf("--winner");
  const takesIndex = argv.indexOf("--takes");
  const winner = winnerIndex !== -1 ? argv[winnerIndex + 1] : undefined;
  const takes = takesIndex !== -1 ? Number(argv[takesIndex + 1]) : 0;

  if (winner && takes > 0) {
    const variant = VARIANTS.find((v) => v.id === winner);
    if (!variant) {
      console.error(`нет варианта ${winner}`);
      return 2;
    }
    const longLine = AUDITION_LINES.find((line) => line.id === "long");
    if (!longLine) return 2;
    const jobs = Array.from({ length: takes }, (_, index) => ({
      id: `${castId}__${winner}__take${index + 1}`,
      cast: castId,
      kind: "take" as const,
      text: longLine.text,
      prompt: variant.prompt,
      label: `дубль ${index + 1}`,
      engine: contract.engine,
      cfg: contract.params.cfg,
      steps: contract.params.steps,
      outPath: `tmp/one-voice/${castId}/take${index + 1}.wav`,
    }));
    mkdirSync(join(ROOT, "data", "build"), { recursive: true });
    writeFileSync(OUT, JSON.stringify(jobs, null, 1), "utf8");
    console.log(`каст: ${contract.name}, промпт: ${winner}`);
    console.log(`дублей: ${jobs.length} → ${OUT}`);
    return 0;
  }

  // Две фразы: нейтральная (тембр) и длинная (дыхание, темп).
  const lines = AUDITION_LINES.filter((line) => line.id === "neutral" || line.id === "long");

  const jobs = VARIANTS.flatMap((variant) =>
    lines.map((line) => ({
      id: `${castId}__${variant.id}__${line.id}`,
      cast: castId,
      kind: "variant" as const,
      text: line.text,
      prompt: variant.prompt,
      label: variant.label,
      engine: contract.engine,
      cfg: contract.params.cfg,
      steps: contract.params.steps,
      outPath: `tmp/one-voice/${castId}/${variant.id}__${line.id}.wav`,
    })),
  );

  mkdirSync(join(ROOT, "data", "build"), { recursive: true });
  writeFileSync(OUT, JSON.stringify(jobs, null, 1), "utf8");

  console.log(`каст: ${contract.name} (${castId})`);
  for (const variant of VARIANTS) {
    console.log(`  ${variant.id.padEnd(10)} ${variant.label}`);
  }
  console.log(`\nзаданий: ${jobs.length} → ${OUT}`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
