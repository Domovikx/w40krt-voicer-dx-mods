/**
 * `phrase_assemble` — склеить части фразы в одну дорожку.
 *
 * Правила (docs/PIPELINE_PLAN.md, раздел 5):
 *   • порядок строго по `index`;
 *   • пауза 0,20 с между частями одного спикера, 0,35 с при смене спикера;
 *   • если части нет на диске — фраза НЕ собирается (уходит в отчёт как неполная),
 *     молча склеивать обрезанное нельзя: в игре это фраза с выпавшим словом.
 *
 * Запуск:
 *   node tools/phrase_assemble.mts --parts tmp/parts_en.jsonl \
 *        --in tmp/listen/parts/en --out tmp/phrases/en
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Part {
  readonly guid: string;
  readonly lang: string;
  readonly index: number;
  readonly speaker: string;
  readonly text: string;
}

const GAP_SAME = 0.2;
const GAP_CHANGE = 0.35;

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

function main(): number {
  const argv = process.argv.slice(2);
  const partsPath = arg(argv, "--parts");
  const inDir = arg(argv, "--in");
  const outDir = arg(argv, "--out");
  if (!partsPath || !inDir || !outDir) {
    console.error("использование: node tools/phrase_assemble.mts --parts <parts.jsonl> --in <dir> --out <dir>");
    return 2;
  }

  const byGuid = new Map<string, Part[]>();
  for (const line of readFileSync(partsPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const part = JSON.parse(line) as Part;
    const list = byGuid.get(part.guid) ?? [];
    list.push(part);
    byGuid.set(part.guid, list);
  }

  mkdirSync(outDir, { recursive: true });
  let assembled = 0;
  const incomplete: string[] = [];

  for (const [guid, parts] of byGuid) {
    parts.sort((a, b) => a.index - b.index);
    const files: string[] = [];
    for (const part of parts) {
      const file = join(inDir, `${guid}__${part.index}.wav`);
      if (!existsSync(file)) break;
      files.push(file);
    }
    if (files.length !== parts.length) {
      incomplete.push(guid);
      continue;
    }

    // Склейка: части → дорожка с тишиной между ними. Паузу вставляем через
    // отдельные входы с anullsrc — ffmpeg так делает без промежуточных файлов.
    const args: string[] = ["-y", "-loglevel", "error"];
    for (const file of files) args.push("-i", file);

    const filters: string[] = [];
    const labels: string[] = [];
    let inputIndex = files.length;
    for (let i = 0; i < files.length; i += 1) {
      filters.push(`[${i}:a]anull[a${i}]`);
      labels.push(`[a${i}]`);
      if (i < files.length - 1) {
        const gap = parts[i]!.speaker === parts[i + 1]!.speaker ? GAP_SAME : GAP_CHANGE;
        args.push("-f", "lavfi", "-t", String(gap), "-i", "anullsrc=r=48000:cl=mono");
        filters.push(`[${inputIndex}:a]anull[g${i}]`);
        labels.push(`[g${i}]`);
        inputIndex += 1;
      }
    }
    filters.push(`${labels.join("")}concat=n=${labels.length}:v=0:a=1[out]`);

    const target = join(outDir, `${guid}.wav`);
    args.push("-filter_complex", filters.join(";"), "-map", "[out]", "-ac", "1", "-ar", "48000", target);
    execFileSync("ffmpeg", args, { stdio: "pipe" });
    assembled += 1;
  }

  if (incomplete.length > 0) {
    const report = join(ROOT, "data", "build", "incomplete.txt");
    mkdirSync(join(ROOT, "data", "build"), { recursive: true });
    writeFileSync(report, `${incomplete.join("\n")}\n`, "utf8");
  }

  console.log(`собрано фраз: ${assembled} · неполных: ${incomplete.length}`);
  if (incomplete.length > 0) console.log(`  список неполных: data/build/incomplete.txt`);
  return assembled === 0 ? 1 : 0;
}

process.exitCode = main();
