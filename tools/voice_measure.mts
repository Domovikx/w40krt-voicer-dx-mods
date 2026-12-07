/**
 * `voice_measure` — измеряем наши же WAV, чтобы у каждого голоса были ЦИФРЫ,
 * а не только слова: тон, «яркость», шумность, темп речи.
 *
 * Зачем: карточка вики должна сразу содержать данные для генерации.
 * Часть из них — факты из вики (роль, возраст), часть — измерения по уже
 * сгенерированной озвучке (27 тыс. файлов в старом дереве). Измерения дают
 * проверяемый «якорь»: если дизайн нового голоса ушёл на 200 Гц, а исходник
 * был 118 — это видно числом, а не на слух.
 *
 * Читаем старые WAV только для анализа (ничего не пишем в папку игры).
 *
 * ВАЖНО: это QA-инструмент, а не источник данных для промпта. Замеры нужны
 * ПОСЛЕ генерации — проверить, что голос не шипит (hfRatio), темп вменяемый
 * (charsPerSecond), а реплики одного персонажа не разъезжаются по тону.
 * Старую озвучку (Qwen3) меряем только для сравнения old-vs-new: она сделана
 * другим движком и эталоном для новых голосов НЕ является.
 *
 * Запуск: node tools/voice_measure.mts [--per-char N] [--dir <путь к папкам персонажей>]
 * Выход:  data/build/voice-measure.mts (артефакт, не в git)
 */

import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
/** По умолчанию — старая озвучка (для A/B old-vs-new); путь можно задать флагом. */
const DEFAULT_DIR =
  "C:/Users/Domo/AppData/LocalLow/Owlcat Games/Warhammer 40000 Rogue Trader/UnityModManager/W40KRTAudioDirectMod/Localization/ruRU";
let OLD_MOD = DEFAULT_DIR;
const CORPUS = join(ROOT, "data", "build", "corpus.jsonl");
const OUT = join(ROOT, "data", "build", "voice-measure.mts");

interface Wav {
  sr: number;
  channels: number;
  samples: Float32Array;
}

/** Минимальный разбор WAV (PCM 8/16/32-bit) — без внешних зависимостей. */
function readWav(path: string): Wav | null {
  const buf = readFileSync(path);
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;
  let offset = 12;
  let sr = 0;
  let channels = 1;
  let bits = 16;
  let dataOffset = -1;
  let dataLength = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      channels = buf.readUInt16LE(body + 2);
      sr = buf.readUInt32LE(body + 4);
      bits = buf.readUInt16LE(body + 14);
    } else if (id === "data") {
      dataOffset = body;
      dataLength = Math.min(size, buf.length - body);
      break;
    }
    offset = body + size + (size % 2);
  }
  if (dataOffset < 0 || sr === 0) return null;
  const bytesPerSample = Math.floor(bits / 8);
  const frames = Math.floor(dataLength / (bytesPerSample * channels));
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch += 1) {
      const p = dataOffset + (i * channels + ch) * bytesPerSample;
      if (bits === 16) sum += buf.readInt16LE(p) / 32768;
      else if (bits === 24) {
        // 24-бит PCM: читаем 3 байта со знаком (апсемпл в 96 кГц даёт именно его)
        const raw = buf.readUIntLE(p, 3);
        const signed = raw >= 0x800000 ? raw - 0x1000000 : raw;
        sum += signed / 8388608;
      } else if (bits === 32) sum += buf.readInt32LE(p) / 2147483648;
      else sum += (buf.readUInt8(p) - 128) / 128;
    }
    mono[i] = sum / channels;
  }
  return { sr, channels, samples: mono };
}

/** Длительность по заголовку WAV (без декодирования) — для темпа речи. */
function wavSeconds(path: string): number {
  const buf = readFileSync(path);
  if (buf.toString("ascii", 0, 4) !== "RIFF") return 0;
  let offset = 12;
  let byteRate = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") byteRate = buf.readUInt32LE(body + 8);
    if (id === "data") return byteRate > 0 ? Math.min(size, buf.length - body) / byteRate : 0;
    offset = body + size + (size % 2);
  }
  return 0;
}

/** Медианный F0 по кадрам (автокорреляция + защита от октавы). */
function f0Median(x: Float32Array, sr: number): number {
  const win = Math.round(0.04 * sr);
  const hop = Math.round(0.02 * sr);
  const minLag = Math.round(sr / 400);
  const maxLag = Math.round(sr / 60);
  const estimates: number[] = [];
  for (let start = 0; start + win < x.length; start += hop) {
    let mean = 0;
    for (let i = 0; i < win; i += 1) mean += x[start + i] ?? 0;
    mean /= win;
    let energy = 0;
    for (let i = 0; i < win; i += 1) {
      const v = (x[start + i] ?? 0) - mean;
      energy += v * v;
    }
    if (Math.sqrt(energy / win) < 0.01) continue;
    const corr: number[] = [];
    for (let lag = minLag; lag <= maxLag; lag += 1) {
      let acc = 0;
      let norm = 0;
      for (let i = 0; i < win - lag; i += 1) {
        const a = (x[start + i] ?? 0) - mean;
        const b = (x[start + i + lag] ?? 0) - mean;
        acc += a * b;
        norm += b * b;
      }
      corr.push(norm > 0 ? acc / Math.sqrt(energy * norm) : 0);
    }
    const best = corr.reduce((m, v, i) => (v > (corr[m] ?? 0) ? i : m), 0);
    const bestValue = corr[best] ?? 0;
    if (bestValue <= 0.35) continue;
    // Октавная защита: берём ПЕРВЫЙ (наименьший лаг) кандидат >= 0.85*best —
    // это основной период. Иначе для женских голосов ловится субгармоника
    // и F0 падает вдвое (проверено: Кассия 99 Гц вместо ~200).
    let chosen = best;
    for (let i = 0; i < corr.length; i += 1) {
      if ((corr[i] ?? 0) >= 0.85 * bestValue) {
        chosen = i;
        break;
      }
    }
    estimates.push(sr / (chosen + minLag));
  }
  if (estimates.length === 0) return 0;
  // 30-й процентиль, а не медиана: ошибки «на октаву вверх» тянут медиану
  // вверх сильнее, чем редкие ошибки вниз. Плюс отсечка физиологического
  // диапазона речи.
  const sane = estimates.filter((v) => v >= 70 && v <= 300).sort((a, b) => a - b);
  if (sane.length === 0) return 0;
  return sane[Math.floor(sane.length * 0.3)] ?? 0;
}

/** Быстрое преобразование Фурье (radix-2, на месте). */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const ur = re[i + k] ?? 0;
        const ui = im[i + k] ?? 0;
        const vr = (re[i + k + len / 2] ?? 0) * cr - (im[i + k + len / 2] ?? 0) * ci;
        const vi = (re[i + k + len / 2] ?? 0) * ci + (im[i + k + len / 2] ?? 0) * cr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** Спектральные признаки: центроид (яркость) и доля энергии выше 6 кГц (шипение). */
function spectral(x: Float32Array, sr: number): { centroid: number; hfRatio: number } {
  const win = 1024;
  const hop = 512;
  const centroids: number[] = [];
  const hf: number[] = [];
  for (let start = 0; start + win < x.length; start += hop) {
    const re = new Float32Array(win);
    const im = new Float32Array(win);
    for (let i = 0; i < win; i += 1) re[i] = (x[start + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1)));
    fft(re, im);
    const binHz = sr / win;
    let num = 0;
    let den = 0;
    let high = 0;
    for (let k = 0; k < win / 2; k += 1) {
      const mag = Math.hypot(re[k] ?? 0, im[k] ?? 0);
      const freq = k * binHz;
      num += freq * mag;
      den += mag;
      if (freq >= 6000) high += mag;
    }
    if (den > 1e-6) {
      centroids.push(num / den);
      hf.push(high / den);
    }
  }
  const med = (arr: number[]): number => {
    if (arr.length === 0) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  };
  return { centroid: med(centroids), hfRatio: med(hf) };
}

function stats(list: number[]): { median: number; min: number; max: number } {
  if (list.length === 0) return { median: 0, min: 0, max: 0 };
  const sorted = [...list].sort((a, b) => a - b);
  return {
    median: sorted[Math.floor(sorted.length / 2)] ?? 0,
    min: sorted[0] ?? 0,
    max: sorted[sorted.length - 1] ?? 0,
  };
}

/** Сколько символов текста на персонажа и сколько секунд озвучки (для темпа). */
function corpusStats(): Map<string, { chars: number; parts: number }> {
  const map = new Map<string, { chars: number; parts: number }>();
  if (!existsSync(CORPUS)) return map;
  for (const line of readFileSync(CORPUS, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as { character: string; text: string };
    const entry = map.get(row.character) ?? { chars: 0, parts: 0 };
    entry.chars += row.text.length;
    entry.parts += 1;
    map.set(row.character, entry);
  }
  return map;
}

function main(argv: readonly string[]): number {
  const perChar = Number(argv[argv.indexOf("--per-char") + 1]) || 25;
  const dirIndex = argv.indexOf("--dir");
  if (dirIndex !== -1 && argv[dirIndex + 1]) OLD_MOD = argv[dirIndex + 1] as string;
  const corpus = corpusStats();
  const result: Record<string, unknown> = {};
  // --flat: в папке лежат WAV без подпапок (например, варианты одного голоса).
  const flat = argv.includes("--flat");
  if (flat && existsSync(OLD_MOD)) {
    const files = readdirSync(OLD_MOD).filter((f) => f.endsWith(".wav")).sort();
    const flatResult: Record<string, unknown> = {};
    for (const file of files) {
      const wav = readWav(join(OLD_MOD, file));
      if (!wav) continue;
      const f0 = f0Median(wav.samples, wav.sr);
      const spec = spectral(wav.samples, wav.sr);
      let energy = 0;
      for (const s2 of wav.samples) energy += s2 * s2;
      flatResult[file.replace(/\.wav$/, "")] = {
        files: 1,
        totalFiles: 1,
        seconds: Number((wav.samples.length / wav.sr).toFixed(1)),
        f0Hz: Math.round(f0),
        f0Range: [Math.round(f0), Math.round(f0)],
        centroidHz: Math.round(spec.centroid),
        hfRatio: Number(spec.hfRatio.toFixed(3)),
        rms: Number(Math.sqrt(energy / wav.samples.length).toFixed(4)),
        charsPerSecond: 0,
        corpusParts: 0,
      };
      console.log(`${file.padEnd(30)} f0=${Math.round(f0)} hf=${spec.hfRatio.toFixed(3)} центроид=${Math.round(spec.centroid)}`);
    }
    writeFileSync(
      join(ROOT, "data", "build", "voice-measure.mts"),
      `/** Сгенерировано: node tools/voice_measure.mts. Руками не править. */

export interface VoiceMeasurement {
  readonly files: number;
  readonly totalFiles: number;
  readonly seconds: number;
  readonly f0Hz: number;
  readonly f0Range: readonly [number, number];
  readonly centroidHz: number;
  readonly hfRatio: number;
  readonly rms: number;
  readonly charsPerSecond: number;
  readonly corpusParts: number;
}

export const MEASURED: Readonly<Record<string, VoiceMeasurement>> = ${JSON.stringify(flatResult, null, 2)};
`,
      "utf8",
    );
    console.log(`
-> ${OUT}`);
    return 0;
  }

  const chars = existsSync(OLD_MOD)
    ? readdirSync(OLD_MOD).filter((d) => !d.includes(".") && d !== "mappings")
    : [];

  for (const character of chars.sort()) {
    const dir = join(OLD_MOD, character);
    const allFiles = readdirSync(dir).filter((f) => f.endsWith(".wav"));
    // Тема речи считаем по ВСЕМ файлам (только заголовки), анализ — по выборке.
    let totalSeconds = 0;
    for (const file of allFiles) totalSeconds += wavSeconds(join(dir, file));
    const files = allFiles.slice(0, perChar);
    const f0s: number[] = [];
    const centroids: number[] = [];
    const hfRatios: number[] = [];
    let seconds = 0;
    let rmsSum = 0;
    for (const file of files) {
      const wav = readWav(join(dir, file));
      if (!wav) continue;
      seconds += wav.samples.length / wav.sr;
      let energy = 0;
      for (const s of wav.samples) energy += s * s;
      rmsSum += Math.sqrt(energy / wav.samples.length);
      const f0 = f0Median(wav.samples, wav.sr);
      if (f0 > 0) f0s.push(f0);
      const spec = spectral(wav.samples, wav.sr);
      centroids.push(spec.centroid);
      hfRatios.push(spec.hfRatio);
    }
    const c = corpus.get(character) ?? { chars: 0, parts: 0 };
    const f0 = stats(f0s);
    const ce = stats(centroids);
    result[character] = {
      files: files.length,
      seconds: Number(seconds.toFixed(1)),
      f0Hz: Math.round(f0.median),
      f0Range: [Math.round(f0.min), Math.round(f0.max)],
      centroidHz: Math.round(ce.median),
      hfRatio: Number((stats(hfRatios).median || 0).toFixed(3)),
      rms: Number((rmsSum / Math.max(1, files.length)).toFixed(4)),
      charsPerSecond: totalSeconds > 0 ? Number((c.chars / totalSeconds).toFixed(2)) : 0,
      totalFiles: allFiles.length,
      corpusParts: c.parts,
    };
    console.log(
      `${character.padEnd(24)} f0=${Math.round(f0.median)} Гц  hf=${stats(hfRatios).median.toFixed(3)}  темп=${(totalSeconds > 0 ? c.chars / totalSeconds : 0).toFixed(2)} симв/с  файлов=${allFiles.length}`,
    );
  }

  mkdirSync(join(ROOT, "data", "build"), { recursive: true });
  writeFileSync(
    OUT,
    `/**
 * Сгенерировано: node tools/voice_measure.mts. Руками не править.
 * Измерения по уже сгенерированной озвучке (старое дерево, ruRU).
 */

export interface VoiceMeasurement {
  readonly files: number;
  readonly seconds: number;
  readonly f0Hz: number;
  readonly f0Range: readonly [number, number];
  readonly centroidHz: number;
  readonly hfRatio: number;
  readonly rms: number;
  readonly charsPerSecond: number;
  readonly corpusParts: number;
  readonly totalFiles: number;
}

export const MEASURED: Readonly<Record<string, VoiceMeasurement>> = ${JSON.stringify(result, null, 2)};
`,
    "utf8",
  );
  console.log(`\n-> ${OUT}`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
