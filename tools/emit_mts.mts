/**
 * `emit_mts` — JSON → типизированный модуль `.mts`.
 *
 * Зачем: артефакты (отчёты прогонов, пробы, статусы) не должны лежать в репозитории
 * как JSON. JSON остаётся МОСТОМ на входе (его пишет Rust-бинарь или чужой
 * инструмент), а код импортирует `.mts`-модуль, который проверяет компилятор.
 *
 * Использование:
 *   node tools/emit_mts.mts <artifact> <вход.json> [выход.mts]
 *
 * Незнакомый артефакт — ошибка, а не «напишем что попало»: новый вид данных =
 * новый тип в `schema/` и запись в реестре ниже.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { SpikeRun } from "../schema/spike.types.mts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

type Converter = (raw: unknown) => SpikeRun;

/**
 * Приведение «сырых» отчётов спайка (их писали Python-скрипты) к модели `SpikeRun`.
 * Схема отчёта одна на все движки — различия только в device/dtype.
 */
const toSpikeRun =
  (opts: { engine: SpikeRun["engine"]; device: string; dtype?: string }): Converter =>
  (raw: unknown): SpikeRun => {
    if (!Array.isArray(raw)) throw new Error("ожидался массив записей отчёта");
    const records = raw as Record<string, unknown>[];
    let loadSeconds: number | undefined;
    const text = (records.find((r) => r["text"]) as { text?: string } | undefined)?.text;
    const cases = [];
    for (const item of records) {
      if (item["stage"] === "load") {
        loadSeconds = Number(item["seconds"]);
        continue;
      }
      cases.push({
        case: String(item["case"] ?? item["control"] ?? "unnamed"),
        control: (item["control"] as string | null) ?? null,
        cfg: Number(item["cfg"] ?? 2.0),
        steps: Number(item["steps"] ?? 10),
        genSeconds: Number(item["seconds"]),
        audioSeconds: Number(item["sec"]),
        sr: Number(item["sr"]),
        bytes: Number(item["bytes"]),
      });
    }
    if (cases.length === 0) throw new Error("в отчёте нет кейсов");
    return {
      engine: opts.engine,
      device: opts.device,
      ...(opts.dtype ? { dtype: opts.dtype } : {}),
      ...(loadSeconds !== undefined ? { loadSeconds } : {}),
      ...(text ? { text } : {}),
      cases,
    };
  };

/** Реестр: артефакт → конвертер. */
const ARTIFACTS: Readonly<Record<string, Converter>> = {
  "spike-voxcpm2": toSpikeRun({ engine: "voxcpm2", device: "cuda", dtype: "bf16" }),
  "spike-qwen3-tts": toSpikeRun({ engine: "qwen3-tts", device: "cpu", dtype: "fp32" }),
};

function main(argv: readonly string[]): number {
  const [artifact, input] = argv;
  if (!artifact || !input) {
    console.error("использование: node tools/emit_mts.mts <artifact> <вход.json> [выход.mts]");
    console.error(`артефакты: ${Object.keys(ARTIFACTS).join(", ")}`);
    return 2;
  }
  const convert = ARTIFACTS[artifact];
  if (!convert) {
    console.error(`неизвестный артефакт: ${artifact}`);
    return 2;
  }
  const value = convert(JSON.parse(readFileSync(input, "utf8")) as unknown);
  const exportName = basename(input).replace(/\.json$/, "").replace(/[^A-Za-z0-9_]/g, "_");
  const out = argv[2] ?? input.replace(/\.json$/, ".mts");

  // Импорт схемы — относительный от места выходного файла, не угаданный.
  const rel = relative(dirname(resolve(out)), join(ROOT, "schema")).replace(/\\/g, "/");
  const schemaPath = `${rel.startsWith(".") ? rel : `./${rel}`}/spike.types.mts`;

  const body = [
    "/**",
    ` * Сгенерировано: node tools/emit_mts.mts ${artifact} ${basename(input)}`,
    " * Руками не править — меняйте источник и перегенерируйте.",
    " */",
    "",
    `import type { SpikeRun } from "${schemaPath}";`,
    "",
    `export const ${exportName}: SpikeRun = ${JSON.stringify(value, null, 2)};`,
    "",
  ].join("\n");

  writeFileSync(out, body, "utf8");
  console.log(`${input} -> ${out} (${value.cases.length} кейсов)`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
