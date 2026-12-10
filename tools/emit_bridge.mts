import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { SPEAKER_VOICE } from "../data/casts/casts.mts";
import { CONTRACTS } from "../data/casts/contracts.mts";
import { designFromProfile } from "../data/casts/design.mts";
import { LANGUAGES } from "../data/languages.mts";

/**
 * `emit_bridge` — единственный мост TS → Rust.
 *
 * Правило проекта: решения и типы живут в TS (`.mts`), считает Rust. Rust не
 * читает `.mts`, поэтому всё, что ему нужно знать, выгружается сюда одним файлом —
 * иначе одна и та же таблица появится второй раз уже в Rust (и разъедется).
 *
 * Запуск: node tools/emit_bridge.mts
 * Выход:  tmp/build/bridge.json
 */

const ROOT = join(import.meta.dirname ?? ".", "..");
const OUT = join(ROOT, "tmp", "build", "bridge.json");

const languages = Object.fromEntries(
  Object.entries(LANGUAGES).map(([code, info]) => [
    code,
    {
      game: info.game,
      file: `${info.game}.json`,
      // Есть ли у языка НАТИВНАЯ озвучка. Сейчас только en; когда появится
      // русская — флаг переключится здесь, и пайплайн сможет брать её вместо TTS.
      dub: info.hasOfficialDub,
    },
  ]),
);

/**
 * Настройки голоса по кастам — чтобы Rust собирал задания без чтения `.mts`.
 * Здесь только то, что нужно синтезу: описание (роль), рефы по языкам, пул,
 * параметры, denoise и движок. Источник — `CastContract`, копий не держим.
 */
const voice = Object.fromEntries(
  Object.entries(CONTRACTS).map(([id, contract]) => {
    const design = designFromProfile(contract);
    const refs = Object.fromEntries(
      Object.entries(contract.refs ?? {}).flatMap(([lang, ref]) => (ref ? [[lang, { path: ref.path }]] : [])),
    );
    const pool = (contract.poolRefs ?? []).map((ref) => ({
      id: ref.id,
      path: ref.path,
      ...(ref.denoise === undefined ? {} : { denoise: ref.denoise }),
    }));
    return [
      id,
      {
        prompt: design.en,
        engine: contract.engine,
        params: { cfg: design.params.cfg, steps: design.params.steps },
        ...(contract.denoise === undefined ? {} : { denoise: contract.denoise }),
        refs,
        pool,
      },
    ];
  }),
);

mkdirSync(join(ROOT, "tmp", "build"), { recursive: true });
writeFileSync(
  OUT,
  `${JSON.stringify({ languages, casts: SPEAKER_VOICE, voice }, null, 1)}\n`,
  "utf8",
);
console.log(
  `языков: ${Object.keys(languages).length} · спикеров: ${Object.keys(SPEAKER_VOICE).length} · кастов с голосом: ${Object.keys(voice).length} → tmp/build/bridge.json`,
);
