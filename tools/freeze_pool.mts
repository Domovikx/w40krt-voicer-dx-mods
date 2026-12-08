/**
 * `freeze_pool` — заморозка НЕСКОЛЬКИХ референсов на один каст (пул массовки).
 *
 * Зачем: у массовки должно быть 2–3 голоса, иначе 27 тыс. реплик звучат одним
 * человеком. Контракт каста получает `poolRefs` (список) и `poolStrategy`
 * (как распределять реплики между голосами).
 *
 * Запуск: node tools/freeze_pool.mts --cast Generic_Male_NPC \
 *           --take tmp/listen/pools/Generic_Male_NPC/final/npc_m_2__t5.wav \
 *           --take tmp/listen/pools/Generic_Male_NPC/final/npc_m_1__t2.wav
 */

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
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

function main(argv: readonly string[]): number {
  const cast = argv[argv.indexOf("--cast") + 1];
  // --voice <id>=<путь>  (id архетипа: npc_m_young и т.п.)
  const takes = argv.filter((a, i) => argv[i - 1] === "--voice");
  if (!cast || takes.length === 0) {
    console.error("использование: node tools/freeze_pool.mts --cast <Id> --voice <id>=<wav> [--voice ...]");
    return 2;
  }

  const dir = join(VOICES, cast, "pool");
  mkdirSync(dir, { recursive: true });

  const refs = takes.map((spec, index) => {
    const [voiceId, src] = spec.split("=");
    if (!voiceId || !src) throw new Error(`ожидалось id=путь, получено: ${spec}`);
    if (!existsSync(src)) throw new Error(`нет файла ${src}`);
    const name = `${voiceId}_ru.wav`;
    const target = join(dir, name);
    copyFileSync(src, target);
    const { sr, seconds } = probe(target);
    const sha256 = createHash("sha256").update(readFileSync(target)).digest("hex");
    console.log(`  ✅ ${name}  ${sr} Гц · ${seconds} с  (из ${src.split(/[\\/]/).pop()})`);
    return { path: relative(ROOT, target).replace(/\\/g, "/"), sr, seconds, sha256 };
  });

  const contract = join(VOICES, cast, `${cast}.mts`);
  let source = readFileSync(contract, "utf8");
  const block =
    `  // Пул: несколько голосов на один каст (27 тыс. реплик одним голосом звучат одинаково).\n` +
    `  poolStrategy: "guid-hash",\n` +
    `  poolRefs: [\n` +
    refs
      .map(
        (r) =>
          `    { path: "${r.path}", sr: ${r.sr}, seconds: ${r.seconds}, sha256: "${r.sha256}" },`,
      )
      .join("\n") +
    `\n  ],\n`;

  source = /  poolRefs: \[[\s\S]*?\n  \],\n/.test(source)
    ? source.replace(/  poolRefs: \[[\s\S]*?\n  \],\n/, block)
    : source.replace("  engine:", block + "  engine:");
  writeFileSync(contract, source, "utf8");

  console.log(`\n${cast}: ${refs.length} голосов в пуле, стратегия guid-hash`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
