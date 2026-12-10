/**
 * `catalog_preview` — что РЕАЛЬНО уйдёт в синтез по каждой части фразы.
 *
 * Зачем: каталог хранит решения (voicing/note/emotion) и текст, но роль и реф
 * живут в контракте каста. При чтении каталога не видно, «с чем этот текст
 * пойдёт» — отсюда и вопрос «где роль?». Этот инструмент показывает готовый
 * payload: роль + эмоция + текст, референс, параметры, denoise.
 *
 * Формат payload зафиксирован воркером (`inference/casting_worker.py`):
 *     text = f"({prompt}){text}"
 *
 * Запуск:
 *   node tools/catalog_preview.mts --lang ru --cast Abelard_Werserian [--limit 3] [--out file.txt]
 */

import type { Speaker } from "../data/casts/speakers.mts";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { SPEAKER_VOICE } from "../data/casts/casts.mts";
import { CONTRACTS } from "../data/casts/contracts.mts";
import { designFromProfile, refForGuid } from "../data/casts/design.mts";
import { composeTtsPayload } from "../data/tts.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Part {
  speaker?: string;
  text?: string;
  tts?: string;
  speakerOverride?: Speaker;
  emotion?: string | null;
}
interface Phrase {
  guid?: string;
  voicing?: string;
  note?: string;
  parts?: Part[];
}
interface Sheet {
  cast?: string;
  language?: string;
  phrases?: Phrase[];
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const lang = arg(argv, "--lang", "ru")!;
  const cast = arg(argv, "--cast");
  const limit = Number(arg(argv, "--limit", "0"));
  const outFile = arg(argv, "--out");
  if (!cast) {
    console.error("использование: node tools/catalog_preview.mts --lang ru --cast <Cast> [--limit N] [--out file]");
    return 2;
  }

  const file = join(ROOT, "data", "catalog", lang, `${cast}.mts`);
  const mod = (await import(`${pathToFileURL(file).href}?v=${Date.now()}`)) as Record<string, unknown>;
  const sheet = Object.values(mod)[0] as Sheet;

  const lines: string[] = [];
  const say = (line = ""): void => {
    lines.push(line);
  };

  say(`# Что уйдёт в синтез: ${cast} · ${lang}`);
  say(`# Формат payload: "(" + промпт + ")" + текст  (см. casting_worker.py)`);
  say("");

  let shown = 0;
  let parts = 0;
  for (const phrase of sheet.phrases ?? []) {
    if (phrase.voicing === "off") {
      say(`— ${phrase.guid}: voicing: off (не озвучиваем${phrase.note ? `, note: ${phrase.note}` : ""})`);
      continue;
    }
    if (limit && shown >= limit) break;
    shown += 1;
    say(`[${phrase.guid}]${phrase.note ? `  · note: ${phrase.note}` : ""}`);

    (phrase.parts ?? []).forEach((part, index) => {
      const speaker = part.speakerOverride ?? part.speaker ?? "?";
      const castId = (SPEAKER_VOICE as Record<string, string | null>)[speaker] ?? null;
      const contract = castId ? CONTRACTS[castId as keyof typeof CONTRACTS] : undefined;
      const design = contract ? designFromProfile(contract) : undefined;
      const emotion = part.emotion ?? null;
      const role = design?.en ?? "(нет роли — задание не создаётся)";
      const text = part.tts ?? part.text ?? "";
      // Payload собирает ЕДИНСТВЕННАЯ функция контракта (data/tts.mts), а не
      // каждый инструмент по-своему — иначе неизбежен рассинхрон.
      const payload = composeTtsPayload({ description: role, text, emotion });
      const ref = contract && phrase.guid ? refForGuid(contract, phrase.guid, lang) : undefined;

      parts += 1;
      say(`  часть ${index + 1} · спикер: ${speaker}${part.speakerOverride ? " (override)" : ""} → каст: ${castId ?? "—"}`);
      say(`    роль:     ${role}`);
      say(`    эмоция:   ${emotion ?? "— (только роль)"}`);
      say(`    payload:  ${payload}`);
      if (ref) say(`    реф:      ${ref.path} · ${ref.seconds} с · denoise: ${contract?.denoise === true ? "да" : "нет"}`);
      if (design) say(`    параметры: cfg ${design.params.cfg}, шагов ${design.params.steps}`);
      say("");
    });
  }

  const output = `${lines.join("\n")}\n`;
  if (outFile) writeFileSync(join(ROOT, outFile), output, "utf8");
  else process.stdout.write(output);

  console.error(`фраз: ${shown}, частей: ${parts}${outFile ? ` → ${outFile}` : ""}`);
  return 0;
}

process.exitCode = await main();
