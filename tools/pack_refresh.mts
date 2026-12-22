/**
 * `pack_refresh` — инкрементальная сборка пака из уже сгенерированных WAV-частей.
 *
 * Повторяет проверенный конвейер пролога (2026-12-14) и пересобирает `pack/<lang>`:
 *   1) parts → `audio_post --mode gain` (выравнивание КАЖДОЙ части до −16 LUFS);
 *   2) `dxv audio assemble` (склейка частей фразы в один WAV);
 *   3) phrases → `audio_post --mode gain` (мастер фразы);
 *   4) `pack_build` (Opus + mappings + manifest).
 *
 * Инкрементальность: нормализованные части и мастер-фразы, которые уже новее
 * исходников, не пересчитываются; склейка и pack_build идут по всем готовым
 * фразам (склейка быстрая, Opus — по сохранённому правилу целиком).
 *
 * Запуск:
 *   node tools/pack_refresh.mts --lang ru [--concurrency N] [--dxv tmp/target/debug/dxv.exe]
 *
 * Конкурентность по умолчанию: 2 днём, 4 ночью (22:00–06:30 MSK) — фоновый режим.
 */

import { spawn } from "node:child_process";
import { existsSync, linkSync, copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Part {
  readonly guid: string;
  readonly lang: string;
  readonly index: number;
  readonly character: string;
  readonly text: string;
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

function rel(p: string): string {
  return relative(ROOT, p).replace(/\\/g, "/");
}

function run(cmd: string, args: readonly string[], label: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, [...args], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let tail = "";
    const onData = (chunk: Buffer): void => {
      const s = chunk.toString("utf8");
      process.stdout.write(s);
      tail = (tail + s).slice(-4000);
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) console.error(`[${label}] exit=${code}; хвост:\n${tail.slice(-600)}`);
      resolve(code ?? 1);
    });
  });
}

function mkdirp(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

/** Разложить список файлов в stage-папки (hardlink, если можно — иначе копия). */
function stageFiles(srcDir: string, names: readonly string[], stageRoot: string, shards: number): string[] {
  rmSync(stageRoot, { recursive: true, force: true });
  const dirs: string[] = [];
  for (let i = 0; i < shards; i += 1) {
    const d = join(stageRoot, String(i));
    mkdirp(d);
    dirs.push(d);
  }
  const n = Math.max(1, shards);
  names.forEach((name, idx) => {
    const src = join(srcDir, name);
    const dst = join(dirs[idx % n]!, name);
    try {
      linkSync(src, dst);
    } catch {
      copyFileSync(src, dst);
    }
  });
  return dirs;
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const lang = arg(argv, "--lang", "ru")!;
  const partsPath = join(ROOT, arg(argv, "--parts", `tmp/build/parts.${lang}.jsonl`)!);
  const rawDir = join(ROOT, arg(argv, "--raw", `tmp/work/parts/${lang}`)!);
  const normDir = join(ROOT, arg(argv, "--norm", `tmp/work/parts_${lang}_norm`)!);
  const phrasesDir = join(ROOT, arg(argv, "--phrases", `tmp/work/phrases_${lang}`)!);
  const masterDir = join(ROOT, arg(argv, "--master", `tmp/work/phrases_${lang}_master`)!);
  const dxv = join(ROOT, arg(argv, "--dxv", "tmp/target/debug/dxv.exe")!);
  // Фоновая нагрузка CPU: днём 2 потока, ночью (22:00–06:30 MSK) — 4 (решение владельца 2026-12-22).
  // Часовой пояс не зависит от системного: UTC+3 (Москва).
  const msk = new Date(Date.now() + 3 * 3600_000);
  const mskHour = msk.getUTCHours() + msk.getUTCMinutes() / 60;
  const autoConcurrency = mskHour >= 22 || mskHour < 6.5 ? 4 : 2;
  const concurrencyArg = arg(argv, "--concurrency");
  const concurrency = Math.max(1, Number(concurrencyArg ?? autoConcurrency));
  const noPack = argv.includes("--no-pack");

  if (!existsSync(partsPath)) {
    console.error(`нет ${rel(partsPath)}`);
    return 2;
  }
  if (!existsSync(dxv)) {
    console.error(`нет ${rel(dxv)} — собери: cargo build -p dxv-cli`);
    return 2;
  }
  const startedAt = Date.now();
  const say = (s: string): void => console.log(`[${((Date.now() - startedAt) / 1000).toFixed(0)}s] ${s}`);

  // 1. Готовые фразы: все части есть в raw.
  const byGuid = new Map<string, Part[]>();
  for (const line of readFileSync(partsPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const part = JSON.parse(line) as Part;
    if (part.lang !== lang) continue;
    const list = byGuid.get(part.guid) ?? [];
    list.push(part);
    byGuid.set(part.guid, list);
  }
  const rawFiles = new Set(readdirSync(rawDir).filter((f) => f.endsWith(".wav")));
  const complete: { guid: string; partFiles: string[] }[] = [];
  let incompleteCount = 0;
  for (const [guid, parts] of byGuid) {
    parts.sort((a, b) => a.index - b.index);
    const partFiles = parts.map((p) => `${guid}__${p.index}.wav`);
    if (partFiles.every((f) => rawFiles.has(f))) complete.push({ guid, partFiles });
    else incompleteCount += 1;
  }
  say(`фраз в корпусе: ${byGuid.size} · готово целиком: ${complete.length} · неполных: ${incompleteCount}`);

  // 2. Нормализация частей (gain −16 LUFS) — только новые/устаревшие.
  mkdirp(normDir);
  const pendingParts: string[] = [];
  for (const { partFiles } of complete) {
    for (const f of partFiles) {
      const dst = join(normDir, f);
      const src = join(rawDir, f);
      if (!existsSync(dst) || statSync(dst).mtimeMs < statSync(src).mtimeMs) pendingParts.push(f);
    }
  }
  say(`нормализация частей: к обработке ${pendingParts.length}`);
  if (pendingParts.length > 0) {
    const shards = Math.min(concurrency, pendingParts.length);
    const stageRoot = join(ROOT, "tmp/build/norm_stage", lang);
    const dirs = stageFiles(rawDir, pendingParts, stageRoot, shards);
    const codes = await Promise.all(
      dirs.map((d, i) =>
        run(process.execPath, ["tools/audio_post.mts", "--in", rel(d), "--out", rel(normDir), "--mode", "gain"], `norm-part-${i}`),
      ),
    );
    rmSync(stageRoot, { recursive: true, force: true });
    if (codes.some((c) => c !== 0)) {
      console.error("ошибка нормализации частей");
      return 1;
    }
  }
  const missingNorm = pendingParts.filter((f) => !existsSync(join(normDir, f)));
  if (missingNorm.length > 0) {
    console.error(`не нормализовано частей: ${missingNorm.length} (пример: ${missingNorm[0]})`);
    return 1;
  }

  // 3. Склейка фраз.
  say("склейка фраз (dxv audio assemble)…");
  const asmCode = await run(dxv, ["audio", "assemble", "--parts", rel(partsPath), "--in", rel(normDir), "--out", rel(phrasesDir)], "assemble");
  if (asmCode !== 0) return 1;

  // 4. Мастер фраз (gain −16 LUFS) — только новые/устаревшие.
  // Сравниваем не с mtime склеенной фразы (assemble переписывает ВСЕ файлы
  // каждый запуск), а с mtime её нормализованных частей — они меняются только
  // когда часть появилась/перегенерирована.
  const normMtime = new Map<string, number>();
  for (const { guid, partFiles } of complete) {
    let max = 0;
    for (const f of partFiles) {
      const dst = join(normDir, f);
      if (existsSync(dst)) max = Math.max(max, statSync(dst).mtimeMs);
    }
    normMtime.set(guid, max);
  }
  mkdirp(masterDir);
  const phraseNames = readdirSync(phrasesDir).filter((f) => f.endsWith(".wav"));
  const pendingPhrases = phraseNames.filter((f) => {
    const dst = join(masterDir, f);
    if (!existsSync(dst)) return true;
    const srcMtime = normMtime.get(basename(f, ".wav")) ?? 0;
    return statSync(dst).mtimeMs < srcMtime;
  });
  say(`мастер фраз: всего ${phraseNames.length}, к обработке ${pendingPhrases.length}`);
  if (pendingPhrases.length > 0) {
    const shards = Math.min(concurrency, pendingPhrases.length);
    const stageRoot = join(ROOT, "tmp/build/master_stage", lang);
    const dirs = stageFiles(phrasesDir, pendingPhrases, stageRoot, shards);
    const codes = await Promise.all(
      dirs.map((d, i) =>
        run(process.execPath, ["tools/audio_post.mts", "--in", rel(d), "--out", rel(masterDir), "--mode", "gain"], `master-${i}`),
      ),
    );
    rmSync(stageRoot, { recursive: true, force: true });
    if (codes.some((c) => c !== 0)) {
      console.error("ошибка мастеринга фраз");
      return 1;
    }
  }
  const missingMaster = pendingPhrases.filter((f) => !existsSync(join(masterDir, f)));
  if (missingMaster.length > 0) {
    console.error(`не смастерено фраз: ${missingMaster.length} (пример: ${missingMaster[0]})`);
    return 1;
  }

  // 5. Пак: Opus + mappings + manifest.
  if (noPack) {
    say("--no-pack: сборка пака пропущена");
    return 0;
  }
  say("сборка пака (pack_build)…");
  const packCode = await run(
    process.execPath,
    [
      "tools/pack_build.mts",
      "--parts",
      rel(partsPath),
      "--audio",
      rel(masterDir),
      "--lang",
      lang,
      "--concurrency",
      String(concurrency),
    ],
    "pack_build",
  );
  if (packCode !== 0) return 1;
  say(`готово: pack/${lang}`);
  return 0;
}

process.exitCode = await main();
