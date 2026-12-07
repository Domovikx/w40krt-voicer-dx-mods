/**
 * `freeze_native` — пакетная заморозка референсов из нативных нарезок.
 *
 * Владелец прослушал нативные референсы + роль и отметил подходящие.
 * Для отмеченных голос НЕ генерируется: нарезка просто копируется в папку
 * каста, прописывается в контракт (`refs.ru`) и в реестр `voices.mts`.
 *
 * Запуск:
 *   node tools/freeze_native.mts Abelard_Werserian Cassia_Orsellio ...
 *   node tools/freeze_native.mts --all-approved     (список из data/build/native-approved.json)
 */

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
const SRC = join(ROOT, "tmp", "refs_cosy");
const VOICES = join(ROOT, "data", "casts", "voices");

function probe(path: string): { sr: number; seconds: number } {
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
      return { sr, seconds: Number((Math.min(size, buf.length - body) / byteRate).toFixed(2)) };
    }
    offset = body + size + (size % 2);
  }
  throw new Error(`не WAV: ${path}`);
}

function freeze(cast: string): boolean {
  const src = join(SRC, `${cast}.wav`);
  const contract = join(VOICES, cast, `${cast}.mts`);
  if (!existsSync(src) || !existsSync(contract)) {
    console.error(`skip ${cast}: нет ${existsSync(src) ? "контракта" : "нативного рефа"}`);
    return false;
  }
  const target = join(VOICES, cast, `${cast}_ru.wav`);
  copyFileSync(src, target);
  const { sr, seconds } = probe(target);
  const sha256 = createHash("sha256").update(readFileSync(target)).digest("hex");
  const relPath = relative(ROOT, target).replace(/\\/g, "/");

  let source = readFileSync(contract, "utf8");
  const refBlock = `  refs: {\n    ru: { path: "${relPath}", sr: ${sr}, seconds: ${seconds}, sha256: "${sha256}" },\n  },\n`;
  source = /  refs: \{[\s\S]*?\n  \},\n/.test(source)
    ? source.replace(/  refs: \{[\s\S]*?\n  \},\n/, refBlock)
    : source.replace("  engine:", refBlock + "  engine:");
  writeFileSync(contract, source, "utf8");

  const registryPath = join(ROOT, "data", "casts", "voices.mts");
  let registry = readFileSync(registryPath, "utf8");
  const entry = `  "${cast}": "./voices/${cast}/${cast}_ru.wav",`;
  registry = new RegExp(`  "${cast}": (null|"[^"]*"),`).test(registry)
    ? registry.replace(new RegExp(`  "${cast}": (null|"[^"]*"),`), entry)
    : registry.replace("} as const;", `${entry}\n} as const;`);
  writeFileSync(registryPath, registry, "utf8");

  console.log(`✅ ${cast.padEnd(26)} ${sr} Гц · ${seconds} с · нативный реф`);
  return true;
}

function main(argv: readonly string[]): number {
  let casts = argv.filter((a) => !a.startsWith("--")) as string[];
  if (argv.includes("--all-approved")) {
    const file = join(ROOT, "data", "build", "native-approved.json");
    if (!existsSync(file)) {
      console.error(`нет ${file} — перечисли касты аргументами`);
      return 2;
    }
    casts = JSON.parse(readFileSync(file, "utf8")) as string[];
  }
  if (casts.length === 0) {
    console.error("использование: node tools/freeze_native.mts <CastId...> | --all-approved");
    return 2;
  }
  let ok = 0;
  for (const cast of casts) if (freeze(cast)) ok += 1;
  console.log(`\nзаморожено: ${ok}/${casts.length}`);
  return ok === casts.length ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
