/**
 * `review_pack` — раскладывает готовые WAV для прослушивания УШАМИ, без HTML.
 *
 * Что делает: берёт задания прогона (`jobs.json` воркера) и раскладывает
 * существующие файлы так, чтобы их можно было слушать плеером:
 *
 *   review/<lang>/<Cast>/001_<первые_слова>.wav   мастер для прослушивания
 *   review/<lang>/<Cast>/001_<первые_слова>.txt   текст + параметры генерации
 *   review/<lang>/<Cast>/_playlist.m3u            играется целиком по порядку
 *   review/<lang>/<Cast>/_index.txt               список с номерами и текстом
 *
 * Запуск:
 *   node tools/review_pack.mts --jobs data/build/tts-variants.json [--lang ru]
 *   node tools/review_pack.mts --jobs ... --post / --post final  (взять после loudnorm)
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
const REVIEW = join(ROOT, "review");

interface Job {
  readonly id: string;
  readonly cast: string;
  readonly variant?: string;
  readonly kind?: string;
  readonly lang?: string;
  readonly text: string;
  readonly prompt?: string;
  readonly refPath?: string;
  readonly cfg?: number;
  readonly steps?: number;
  readonly outPath: string;
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** Имя файла для человека: первые слова реплики, без запрещённых символов. */
/** Порядок языков при `--flat`: сначала русский и английский, дальше по игре. */
const LANG_ORDER = ["ru", "en", "de", "fr", "es", "ja", "zh", "tr"];
const langRank = (lang: string | undefined): number => {
  const i = LANG_ORDER.indexOf(lang ?? "");
  return i === -1 ? LANG_ORDER.length : i;
};

function slug(text: string, limit = 48): string {
  const cleaned = text
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/[«»"]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  return cleaned.slice(0, limit) || "phrase";
}

function main(): number {
  const argv = process.argv.slice(2);
  const jobsPath = arg(argv, "--jobs");
  const langFallback = arg(argv, "--lang", "ru")!;
  /** Суффикс папки: `final` — взять файл, обработанный loudnorm. */
  const post = arg(argv, "--post");
  /**
   * `--flat <имя>` — сложить всё в одну папку `review/<имя>/`, добавив язык и каст
   * в имя файла. Нужно для сравнения: одна фраза на 8 языках удобнее в одном списке,
   * чем в восьми папках.
   */
  const flat = arg(argv, "--flat");
  if (!jobsPath) {
    console.error("использование: node tools/review_pack.mts --jobs <jobs.json> [--lang ru] [--post final]");
    return 2;
  }

  const jobs = JSON.parse(readFileSync(jobsPath, "utf8")) as Job[];

  // Кто куда: язык берём из задания, если он там есть (языковой тест).
  const buckets = new Map<string, Job[]>();
  for (const job of jobs) {
    const lang = job.lang ?? langFallback;
    const key = flat ? flat : `${lang}/${job.cast}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(job);
  }

  let copied = 0;
  const missing: string[] = [];

  for (const [key, list] of [...buckets.entries()].sort()) {
    const dir = join(REVIEW, key);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });

    const sorted = flat
      ? [...list].sort((a, b) => langRank(a.lang) - langRank(b.lang) || a.cast.localeCompare(b.cast))
      : [...list].sort((a, b) => a.id.localeCompare(b.id));
    const playlist: string[] = [];
    const index: string[] = [`# ${key}`, ""];

    sorted.forEach((job, i) => {
      const source = join(ROOT, job.outPath);
      const alt = post ? join(dirname(source), post, ...source.split(/[\\/]/).slice(-1)) : undefined;
      const wav = alt && existsSync(alt) ? alt : source;
      if (!existsSync(wav)) {
        missing.push(job.outPath);
        return;
      }
      const num = String(i + 1).padStart(3, "0");
      const lang = job.lang ?? langFallback;
      const base = flat ? `${num}_${lang}__${job.cast}` : `${num}_${slug(job.text)}`;
      const target = join(dir, `${base}.wav`);
      copyFileSync(wav, target);

      const meta = [
        `ТЕКСТ:    ${job.text}`,
        `КАСТ:     ${job.cast}`,
        `ID:       ${job.id}`,
        job.kind ? `ТИП:      ${job.kind}` : undefined,
        job.prompt ? `ПРОМПТ:   ${job.prompt}` : undefined,
        job.refPath ? `РЕФ:      ${job.refPath}` : undefined,
        job.cfg !== undefined ? `ПАРАМЕТРЫ: cfg ${job.cfg}, шагов ${job.steps ?? "?"}` : undefined,
        `ФАЙЛ:     ${relative(ROOT, wav).replace(/\\/g, "/")}`,
      ]
        .filter(Boolean)
        .join("\n");
      writeFileSync(join(dir, `${base}.txt`), `${meta}\n`, "utf8");

      playlist.push(`${base}.wav`);
      index.push(`${num}. ${job.text}`);
      copied += 1;
    });

    if (playlist.length === 0) {
      rmSync(dir, { recursive: true, force: true });
      continue;
    }
    writeFileSync(join(dir, "_playlist.m3u8"), `${playlist.join("\n")}\n`, "utf8");
    writeFileSync(join(dir, "_index.txt"), `${index.join("\n")}\n`, "utf8");
    console.log(`${key}: ${playlist.length} файлов → review/${key}/_playlist.m3u8`);
  }

  if (missing.length > 0) {
    console.log(`\nнет файлов (пропущено): ${missing.length}`);
  }
  console.log(`\nвсего разложено: ${copied}`);
  return copied === 0 ? 1 : 0;
}

process.exitCode = main();
