/**
 * `freeze_ref` — заморозить выбранный дубль как референс голоса каста.
 *
 * Шаги: скопировать WAV в папку каста → измерить (sr/секунды/sha256) →
 * записать `refs: { <lang>: {...} }` в контракт → прописать путь в реестре.
 * После этого все реплики каста генерируются КЛОНОМ этого референса, и голос
 * не «прыгает» между фразами.
 *
 * Запуск:
 *   node tools/freeze_ref.mts --cast Abelard_Werserian --file tmp/one-voice/take3.wav --lang ru
 */

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
const VOICES = join(ROOT, "data", "casts", "voices");

/** Заголовок WAV: частота и длительность без декодирования. */
function probe(path: string): { sr: number; seconds: number; channels: number; bits: number } {
  const buf = readFileSync(path);
  let offset = 12;
  let sr = 0;
  let channels = 1;
  let bits = 16;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      channels = buf.readUInt16LE(body + 2);
      sr = buf.readUInt32LE(body + 4);
      bits = buf.readUInt16LE(body + 14);
    }
    if (id === "data") {
      const byteRate = sr * channels * (bits / 8);
      return { sr, channels, bits, seconds: Number((Math.min(size, buf.length - body) / byteRate).toFixed(2)) };
    }
    offset = body + size + (size % 2);
  }
  throw new Error(`не WAV: ${path}`);
}

function main(argv: readonly string[]): number {
  const arg = (name: string): string | undefined => {
    const index = argv.indexOf(name);
    return index !== -1 ? argv[index + 1] : undefined;
  };
  const cast = arg("--cast");
  const file = arg("--file");
  const lang = arg("--lang") ?? "ru";
  if (!cast || !file) {
    console.error("использование: node tools/freeze_ref.mts --cast <Id> --file <wav> [--lang ru]");
    return 2;
  }
  if (!existsSync(file)) {
    console.error(`нет файла ${file}`);
    return 2;
  }

  const target = join(VOICES, cast, `${cast}_${lang}.wav`);
  copyFileSync(file, target);
  const { sr, seconds } = probe(target);
  const sha256 = createHash("sha256").update(readFileSync(target)).digest("hex");
  const relPath = relative(ROOT, target).replace(/\\/g, "/");

  // 1) контракт: refs: { <lang>: { path, sr, seconds, sha256 } }
  const contractPath = join(VOICES, cast, `${cast}.mts`);
  let source = readFileSync(contractPath, "utf8");
  const refBlock = `  refs: {\n    ${lang}: { path: "${relPath}", sr: ${sr}, seconds: ${seconds}, sha256: "${sha256}" },\n  },\n`;
  if (/  refs: \{[\s\S]*?\n  \},\n/.test(source)) {
    source = source.replace(/  refs: \{[\s\S]*?\n  \},\n/, refBlock);
  } else {
    source = source.replace("  engine:", refBlock + "  engine:");
  }
  writeFileSync(contractPath, source, "utf8");

  // 2) реестр: путь рефа
  const registryPath = join(ROOT, "data", "casts", "voices.mts");
  let registry = readFileSync(registryPath, "utf8");
  const entry = `  "${cast}": "./voices/${cast}/${cast}_${lang}.wav",`;
  if (new RegExp(`  "${cast}": (null|"[^"]*"),`).test(registry)) {
    registry = registry.replace(new RegExp(`  "${cast}": (null|"[^"]*"),`), entry);
  } else {
    registry = registry.replace("} as const;", `${entry}\n} as const;`);
  }
  writeFileSync(registryPath, registry, "utf8");

  console.log(`референс заморожен: ${relPath}`);
  console.log(`  ${sr} Гц, ${seconds} с, ${(seconds * sr).toFixed(0)} сэмплов, sha256 ${sha256.slice(0, 12)}…`);
  console.log("дальше: npm run verify");
  return 0;
}

process.exitCode = main(process.argv.slice(2));
