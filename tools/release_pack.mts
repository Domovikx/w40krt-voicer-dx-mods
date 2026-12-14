/**
 * `release_pack` — собрать релизные архивы: мод (main) и озвучку (voice-<lang>).
 *
 * Модель взята у TSSR/Neon (см. tmp/research/delivery-summary.md):
 *   • раскладка архива = раскладка установки: распаковал в папку мода — поставил;
 *   • main и voice — РАЗНЫЕ архивы, чтобы фикс DLL не заставлял качать гигабайты;
 *   • одна версия-штамп на выпуск (`YYYY.MM.DD-HHMM`);
 *   • после записи архив проверяется `7z t` (CRC всех файлов);
 *   • исполняемых файлов в архивах нет (требование Nexus).
 *
 * Запуск:
 *   node tools/release_pack.mts --lang ru [--version 2026.12.11-1900] [--out dist]
 */

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
const DIST = join(ROOT, "dist");

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** `7z` ищется как у TSSR: переменная окружения → Program Files → PATH. */
function find7z(): string {
  const candidates = [
    process.env.SEVEN_ZIP,
    "C:\\Program Files\\7-Zip\\7z.exe",
    "C:\\Program Files (x86)\\7-Zip\\7z.exe",
    "7z",
  ].filter(Boolean) as string[];
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ["i"], { stdio: "pipe" });
      return candidate;
    } catch {
      /* пробуем следующий */
    }
  }
  throw new Error("не найден 7z.exe (поставь 7-Zip или задай SEVEN_ZIP)");
}

/** Дамп версии: `YYYY.MM.DD-HHMM` — одна на весь выпуск. */
function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function sevenZip(bin: string, args: string[], cwd: string): void {
  execFileSync(bin, args, { cwd, stdio: "pipe" });
}

/**
 * Собрать архив из набора `[путь в архиве, файл на диске]`.
 *
 * Пишем из staging-каталога: 7z хранит пути относительно cwd, поэтому раскладка
 * архива = раскладка установки (как у TSSR). Иначе с cwd=ROOT в архив поехали бы
 * `runtime/...`, чего мод не ждёт.
 */
function build(bin: string, name: string, files: [string, string][], level: number): string {
  const staging = join(ROOT, "tmp", "release-staging");
  rmSync(staging, { recursive: true, force: true });
  for (const [rel, src] of files) {
    const dst = join(staging, rel);
    mkdirSync(join(dst, ".."), { recursive: true });
    copyFileSync(src, dst);
  }
  const target = join(DIST, name);
  rmSync(target, { force: true });
  sevenZip(bin, ["a", "-t7z", `-mx=${level}`, "-bso0", "-bsp0", "-y", target, ...files.map(([rel]) => rel)], staging);
  // CRC-проверка обязательна: битый архив в релиз не уезжает.
  sevenZip(bin, ["t", "-bd", target], staging);
  rmSync(staging, { recursive: true, force: true });
  return target;
}

function main(): number {
  const argv = process.argv.slice(2);
  const lang = arg(argv, "--lang", "ru")!;
  const version = arg(argv, "--version") ?? stamp();
  const bin = find7z();

  mkdirSync(DIST, { recursive: true });

  // ── main: мод + зависимости ───────────────────────────────────────────────
  const runtime = join(ROOT, "runtime");
  const modDll = join(runtime, "W40KRTAudioDirectMod.dll");
  if (!existsSync(modDll)) {
    console.error("нет runtime/W40KRTAudioDirectMod.dll — собери: runtime/compile.bat");
    return 1;
  }
  const mainFiles: [string, string][] = [
    ["Info.json", join(runtime, "Info.json")],
    ["W40KRTAudioDirectMod.dll", modDll],
  ];
  // Concentus и его зависимости обязательны: без них opus не декодируется.
  for (const lib of [
    "bass.dll",
    "bassopus.dll",
    "Concentus.dll",
    "System.Buffers.dll",
    "System.Memory.dll",
    "System.Numerics.Vectors.dll",
    "System.Runtime.CompilerServices.Unsafe.dll",
  ]) {
    const path = join(runtime, "bin", "Release", lib);
    if (!existsSync(path)) {
      console.error(`нет ${lib} — пересобери (compile.bat копирует зависимости)`);
      return 1;
    }
    mainFiles.push([lib, path]);
  }
  const installDoc = join(ROOT, "docs", "DISTRIBUTION.md");
  if (existsSync(installDoc)) mainFiles.push(["INSTALL.md", installDoc]);

  const mainArchive = build(bin, `W40KRT-Voice-main-v${version}.7z`, mainFiles, 9);

  // ── voice: только папка языка ─────────────────────────────────────────────
  // Пак теперь плоский: pack/<lang>/<Cast>/… + mappings/. В архив кладём его
  // содержимое с префиксом Localization/<lang>/ — «распаковал в папку мода = поставил».
  const langRoot = join(ROOT, "pack", lang);
  if (!existsSync(langRoot)) {
    console.error(`нет pack/${lang} — собери: node tools/pack_build.mts --lang ${lang}`);
    return 1;
  }
  const voiceFiles: [string, string][] = [];
  const walk = (dir: string, relBase: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path, `${relBase}/${entry.name}`);
      else if (entry.name !== "manifest.json" && entry.name !== "INSTALL.md") {
        voiceFiles.push([`${relBase}/${entry.name}`, path]);
      }
    }
  };
  walk(langRoot, `Localization/${lang}`);

  // opus уже сжат: solid и максимальный уровень тут только вредят времени распаковки.
  const voiceArchive = build(bin, `W40KRT-Voice-${lang}-v${version}.7z`, voiceFiles, 1);

  const size = (p: string) => (readFileSync(p).length / 1024 / 1024).toFixed(1);
  const rel = (p: string) => p.replace(ROOT + "\\", "").replace(/\\/g, "/");
  writeFileSync(
    join(DIST, `RELEASE-${version}.txt`),
    `Версия: ${version}\n` +
      `main: ${rel(mainArchive)} (${size(mainArchive)} МБ)\n` +
      `voice-${lang}: ${rel(voiceArchive)} (${size(voiceArchive)} МБ, файлов ${voiceFiles.length})\n` +
      `Установка: распаковать main и voice в папку мода UnityModManager/W40KRTAudioDirectMod/.\n`,
    "utf8",
  );

  console.log(`релиз ${version}`);
  console.log(`  ${rel(mainArchive)} · ${size(mainArchive)} МБ (файлов ${mainFiles.length})`);
  console.log(`  ${rel(voiceArchive)} · ${size(voiceArchive)} МБ (файлов ${voiceFiles.length})`);
  console.log(`  -> dist/RELEASE-${version}.txt`);
  return 0;
}

process.exitCode = main();
