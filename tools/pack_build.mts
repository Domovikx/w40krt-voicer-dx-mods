/**
 * `pack_build` — собрать ГОТОВЫЙ пак: WAV из прогона → Opus + mappings + манифест.
 *
 * Что на выходе (см. docs/ARTIFACTS.md):
 *
 *   pack/<lang>/Localization/<Cast>/<guid>.opus   аудио, имена = GUID
 *   pack/<lang>/mappings/mappings.json            {"entries":[{"t": текст, "w": путь}]}
 *   pack/<lang>/manifest.json                     версия, счётчики, хеши
 *
 * Запуск:
 *   node tools/pack_build.mts --jobs data/build/tts-variants.json --lang ru --post final
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { AUDIO } from "../data/audio.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Job {
  readonly id: string;
  readonly cast: string;
  readonly guid?: string;
  readonly lang?: string;
  readonly text: string;
  readonly outPath: string;
  readonly engine?: string;
  readonly seed?: number;
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** Имя файла в паке: GUID, если он есть, иначе — id задания без запрещённых символов. */
function fileName(job: Job): string {
  const base = job.guid ? job.guid.toLowerCase() : job.id;
  return `${base.replace(/[^a-z0-9._-]/gi, "_")}.opus`;
}

function main(): number {
  const argv = process.argv.slice(2);
  const jobsPath = arg(argv, "--jobs");
  const lang = arg(argv, "--lang", "ru")!;
  const post = arg(argv, "--post", "final")!;
  const outRoot = join(ROOT, "pack", lang);
  if (!jobsPath) {
    console.error("использование: node tools/pack_build.mts --jobs <jobs.json> [--lang ru] [--post final]");
    return 2;
  }

  const all = JSON.parse(readFileSync(jobsPath, "utf8")) as Job[];
  // В пак кладём только задания своего языка (языковой тест держит все 8 сразу).
  const jobs = all.filter((job) => (job.lang ?? lang) === lang);
  const entries: { t: string; w: string }[] = [];
  let encoded = 0;
  let bytes = 0;
  const missing: string[] = [];

  for (const job of jobs) {
    const src = join(ROOT, job.outPath);
    const finalSrc = join(dirname(src), post, job.outPath.split(/[\\/]/).pop()!);
    const wav = existsSync(finalSrc) ? finalSrc : src;
    if (!existsSync(wav)) {
      missing.push(job.outPath);
      continue;
    }

    const rel = join("Localization", job.cast, fileName(job));
    const dst = join(outRoot, rel);
    mkdirSync(dirname(dst), { recursive: true });

    // Атомарная запись: ffmpeg пишет в .part, потом rename — битый файл не попадёт в пак.
    const tmp = `${dst}.part`;
    execFileSync(
      "ffmpeg",
      [
        "-y", "-loglevel", "error",
        "-i", wav,
        "-ac", String(AUDIO.channels),
        "-ar", String(AUDIO.opus.sampleRate),
        "-c:a", AUDIO.opus.codec,
        "-b:a", `${AUDIO.opus.bitrateKbps}k`,
        "-f", "opus", // расширение .part ffmpeg сам не распознаёт
        tmp,
      ],
      { stdio: "pipe" },
    );
    rmSync(dst, { force: true });
    renameSync(tmp, dst);

    encoded += 1;
    bytes += statSync(dst).size;
    entries.push({ t: job.text, w: rel.replace(/\\/g, "/") });
  }

  // Чистим хвосты прошлой сборки: файл, которого нет в новой раскладке, удаляем —
  // иначе в паке копятся реплики от старых прогонов (поймано 2026-12-08: в паке
  // остались фразы первого языкового теста и раздули его с 32 до 42 файлов).
  const keep = new Set(entries.map((e) => e.w));
  let removed = 0;
  const audioRoot = join(outRoot, "Localization");
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      const rel = relative(outRoot, path).replace(/\\/g, "/");
      if (name.endsWith(".opus") && !keep.has(rel)) {
        rmSync(path, { force: true });
        removed += 1;
      }
    }
  };
  walk(audioRoot);

  // mappings: формат мода — {"entries":[{"t": текст, "w": путь}]}
  const mappingsPath = join(outRoot, "mappings", "mappings.json");
  mkdirSync(dirname(mappingsPath), { recursive: true });
  writeFileSync(mappingsPath, JSON.stringify({ version: 1, entries }, null, 1), "utf8");
  const mappingsSha = createHash("sha256").update(readFileSync(mappingsPath)).digest("hex");

  const manifest = {
    pack: `w40krt-voice-${lang}`,
    version: "0.0.1",
    lang,
    built: new Date().toISOString(),
    engine: jobs[0]?.engine ?? "voxcpm2",
    phrases: entries.length,
    bytes,
    audio: "Localization/",
    mappings: "mappings/mappings.json",
    hashes: { "mappings/mappings.json": `sha256:${mappingsSha}` },
  };
  writeFileSync(join(outRoot, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`, "utf8");
  writeFileSync(
    join(outRoot, "INSTALL.md"),
    `# Установка пака ${lang}\n\n` +
      `1. Скопировать \`Localization/\` и \`mappings/\` в папку мода:\n` +
      `   \`<мод>/Localization/${lang === "ru" ? "ruRU" : lang}/\`\n` +
      `2. Включить в UMM язык \`${lang}\`.\n\n` +
      `Файлов: ${entries.length}, размер: ${(bytes / 1024 / 1024).toFixed(1)} МБ.\n`,
    "utf8",
  );

  console.log(`пак: ${relative(ROOT, outRoot)}`);
  console.log(`  аудио: ${encoded} файлов, ${(bytes / 1024 / 1024).toFixed(2)} МБ`);
  console.log(`  mappings: ${entries.length} записей`);
  if (removed > 0) console.log(`  удалено лишних из прошлой сборки: ${removed}`);
  if (missing.length > 0) console.log(`  пропущено (нет WAV): ${missing.length}`);
  return encoded === 0 ? 1 : 0;
}

process.exitCode = main();
