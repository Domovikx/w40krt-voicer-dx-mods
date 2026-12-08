/**
 * `casting_status` — сколько голосов готово, сколько осталось.
 *
 * Считает по фактам, а не по памяти:
 *   • готов (frozen) — у каста есть замороженный референс в контракте;
 *   • тест (testing) — есть сгенерированные файлы, но референс не выбран;
 *   • ждёт (pending) — ничего не сгенерировано.
 *
 * Запуск: node tools/casting_status.mts
 */

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { CONTRACTS } from "../data/casts/contracts.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
const OUT = join(ROOT, "tmp", "one-voice");

function countFiles(dir: string): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).filter((f) => f.endsWith(".wav")).length;
}

function main(): number {
  const rows: { cast: string; state: "frozen" | "testing" | "pending"; files: number; ref?: string }[] = [];

  for (const [id, contract] of Object.entries(CONTRACTS)) {
    const refs = contract.refs ?? {};
    const langs = Object.keys(refs);
    const pool = contract.poolRefs ?? [];
    const files = countFiles(join(OUT, id));
    const frozen = langs.length > 0 || pool.length > 0;
    const state: "frozen" | "testing" | "pending" = frozen ? "frozen" : files > 0 ? "testing" : "pending";
    const label = pool.length > 0 ? `${pool.length} голосов` : langs.join(",");
    rows.push({ cast: id, state, files, ...(frozen ? { ref: label } : {}) });
  }

  rows.sort((a, b) => {
    const order = { frozen: 0, testing: 1, pending: 2 };
    return order[a.state] - order[b.state] || a.cast.localeCompare(b.cast);
  });

  const icon = { frozen: "✅", testing: "🎧", pending: "⏳" } as const;
  for (const row of rows) {
    const ref = row.ref ? ` реф: ${row.ref}` : "";
    console.log(`${icon[row.state]} ${row.cast.padEnd(26)} ${row.state.padEnd(8)} файлов: ${String(row.files).padStart(3)}${ref}`);
  }

  const frozen = rows.filter((r) => r.state === "frozen").length;
  const testing = rows.filter((r) => r.state === "testing").length;
  const pending = rows.filter((r) => r.state === "pending").length;

  console.log(`\nитого: ${rows.length} кастов · готово ${frozen} · в работе ${testing} · ждёт ${pending}`);
  return 0;
}

process.exitCode = main();
