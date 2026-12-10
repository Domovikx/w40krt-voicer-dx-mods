/**
 * `wiki_fetch` — кэш описаний персонажей из Warhammer 40k Fandom → `.mts`.
 *
 * Почему `.mts`, а не markdown/json: выжимку читает КОД (сверка источников,
 * подсказки для профилей голоса). Типизированный модуль импортируется напрямую.
 *
 * Запуск: node tools/wiki_fetch.mts [--force]
 * Выход:  data/wiki/<Id>.mts + data/wiki/index.mts (реестр)
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { pathToFileURL } from "node:url";

import type { CastContract } from "../schema/cast.types.mts";
import type { VoiceDossier, WikiInfoRow, WikiPage } from "../data/wiki/wiki.types.mts";
import { designFromProfile } from "../data/casts/design.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
const VOICES = join(ROOT, "data", "casts", "voices");
const OUT = join(ROOT, "data", "wiki");
const API = "https://warhammer40k.fandom.com/api.php";

const SITE = "warhammer40k.fandom.com";
/** Вторая вики: в ней есть страницы персонажей DLC, которых нет на Fandom. */
const SITE_RT = "roguetrader.wh40k.wiki";

/**
 * Персонажи, чья страница лежит на roguetrader.wh40k.wiki (или под другим
 * названием). Проверено руками 2026-12-07: «Eogann» в каталоге — это Eogunn
 * Februs (генетор-спутник из DLC), «Manipulus» — архетип техножреца.
 */
const EXTERNAL: Readonly<Record<string, { host: string; title: string; note?: string }>> = {
  Edelthrad: { host: SITE_RT, title: "Edelthrad_von_Valancius", note: "кузен Лорд-капитана, пролог" },
  Eogann: { host: SITE_RT, title: "Eogunn", note: "в каталоге «Eogann», в игре — Eogunn Februs" },
  Manipulus: {
    host: SITE_RT,
    title: "Manipulus",
    note: "архетип техножреца (OriginCompanionOnly), не именной персонаж — профиль pool",
  },
};
const LICENSE_NOTE = "CC-BY-SA 3.0, Fandom; берём факты (роль, возрастная полоса), не текст";

/** Имена для поиска, если не совпадают с `name` в контракте. */
const SEARCH_ALIASES: Readonly<Record<string, string>> = {
  Narrator: "Rogue Trader (game)",
  Manipulus: "Manipulus (Adeptus Mechanicus)",
  "Psyker (NPC)": "Sanctioned Psyker",
  "Seneschal (NPC)": "Seneschal",
  "Generic Male NPC": "Rogue Trader (game)",
  "Generic Female NPC": "Rogue Trader (game)",
  Smuggler: "Rogue Trader (game)",
};

/** Примечания к источникам, которые нашлись не по персонажу (проверено глазами). */
const SOURCE_NOTES: Readonly<Record<string, string>> = {
  Manipulus: "страница про фракцию Adeptus Mechanicus, не про персонажа — профиль draft",
  Narrator: "общая страница игры, персонажа-рассказчика в вики нет",
  "Generic Male NPC": "общая страница игры, пул массовки",
  "Generic Female NPC": "общая страница игры, пул массовки",
  Smuggler: "общая страница игры, пул массовки",
  "Psyker (NPC)": "общая страница про псайкеров, не про конкретного NPC",
  "Seneschal (NPC)": "общая страница про должность, не про конкретного NPC",
};

interface SearchResponse {
  query?: { search?: { title: string }[] };
}
interface ParseResponse {
  parse?: { text?: { "*"?: string } };
}

async function json<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { "user-agent": "w40krt-voicer-dx/0.1 (research)" } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return (await response.json()) as T;
}

/** API конкретной вики (`/api.php` есть у обеих). */
const apiOf = (host: string): string => `https://${host}/api.php`;

function castNames(): { id: string; name: string }[] {
  const result: { id: string; name: string }[] = [];
  for (const id of readdirSync(VOICES).sort()) {
    const file = join(VOICES, id, `${id}.mts`);
    if (!existsSync(file)) continue;
    const match = /name:\s*"([^"]+)"/.exec(readFileSync(file, "utf8"));
    result.push({ id, name: match?.[1] ?? id.replace(/_/g, " ") });
  }
  return result;
}

async function findPage(name: string): Promise<string | null> {
  const query = SEARCH_ALIASES[name] ?? name;
  const search = await json<SearchResponse>(
    `${apiOf(SITE)}?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=5`,
  );
  const hits = search.query?.search ?? [];
  if (hits.length === 0) return null;
  const exact = hits.find((h) => h.title.toLowerCase() === query.toLowerCase());
  return (exact ?? hits[0])?.title ?? null;
}

const stripTags = (chunk: string): string =>
  chunk
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8212;/g, "—")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

async function fetchPage(host: string, title: string): Promise<{ info: WikiInfoRow[]; lead: string }> {
  const data = await json<ParseResponse>(
    `${apiOf(host)}?action=parse&page=${encodeURIComponent(title)}&prop=text&section=0&format=json&disableeditsection=1`,
  );
  const html = data.parse?.text?.["*"] ?? "";
  const info: WikiInfoRow[] = [];
  const rowRe = /<h3[^>]*pi-data-label[^>]*>([\s\S]*?)<\/h3>\s*<div[^>]*pi-data-value[^>]*>([\s\S]*?)<\/div>/g;
  for (const match of html.matchAll(rowRe)) {
    const label = stripTags(match[1] ?? "");
    const value = stripTags(match[2] ?? "");
    if (label && value) info.push({ label, value });
  }
  return { info, lead: stripTags(html) };
}

/** Профиль из контракта каста (там рукописные факты: роль, возраст, черты). */
async function loadCast(id: string): Promise<CastContract | null> {
  const path = join(VOICES, id, `${id}.mts`);
  if (!existsSync(path)) return null;
  const mod = (await import(pathToFileURL(path).href)) as Record<string, CastContract>;
  return mod[id] ?? null;
}

/** Досье для синтеза: факты каста + измерения по озвучке. */
function composeVoice(
  profile: CastContract["profile"] | null,
  contract: CastContract | null,
): VoiceDossier | undefined {
  if (!profile) return undefined;
  const design = contract ? designFromProfile(contract) : null;
  const prompt = design
    ? {
        basic: design.layers.basic,
        textured: design.layers.textured,
        presentation: design.layers.presentation,
        en: design.en,
        ru: design.ru,
      }
    : undefined;
  return {
    role: profile.role,
    age: profile.age,
    ...(profile.origin ? { origin: profile.origin } : {}),
    traits: profile.traits,
    ...(prompt ? { prompt } : {}),
    sources: profile.sources,
    status: profile.status,
  };
}

/** Модуль страницы: заголовок без URL (он в `source`), тип — рядом (`./`). */
function renderPage(page: WikiPage): string {
  const literal = JSON.stringify(page, null, 2);
  return `/**
 * Сгенерировано: node tools/wiki_fetch.mts. Руками не править.
 */

import type { WikiPage } from "./wiki.types.mts";

export const ${page.id}: WikiPage = ${literal};
`;
}

/**
 * `index.mts` — бочка + реестр: перечень страниц и карта «каст → страница».
 * Один файл, потому что потребителю почти всегда нужен именно реестр.
 */
function renderIndex(pages: { id: string; present: boolean }[]): string {
  const imports = pages
    .filter((p) => p.present)
    .map((p) => `import { ${p.id} } from "./${p.id}.mts";`)
    .join(String.fromCharCode(10));
  const entries = pages
    .map((p) => `  ${JSON.stringify(p.id)}: ${p.present ? p.id : "null"},`)
    .join(String.fromCharCode(10));
  return `/**
 * Сгенерировано: node tools/wiki_fetch.mts. Руками не править.
 *
 * Реестр кэша вики: имя каста → страница (null — страницы нет).
 * Потребители импортируют WIKI отсюда.
 */

import type { WikiRegistry } from "./wiki.types.mts";
${imports}

export const WIKI: WikiRegistry = {
${entries}
};
`;
}

async function main(argv: readonly string[]): Promise<number> {
  mkdirSync(OUT, { recursive: true });
  const force = argv.includes("--force");
  const fetchedAt = new Date().toISOString();
  const pages: { id: string; present: boolean }[] = [];
  const rows: string[] = [];

  for (const { id, name } of castNames()) {
    const target = join(OUT, `${id}.mts`);
    if (existsSync(target) && !force) {
      // Кэш вики не перекачиваем, но досье (профиль + измерения) обновляем:
      // оно зависит от контракта каста и от свежих измерений, а не от сети.
      const page = await import(pathToFileURL(target).href) as Record<string, WikiPage>;
      const existing = page[id];
      if (existing) {
        const voice = composeVoice((await loadCast(id))?.profile ?? null, await loadCast(id));
        writeFileSync(target, renderPage({ ...existing, ...(voice ? { voice } : {}) }), "utf8");
        pages.push({ id, present: true });
        rows.push(`${id.padEnd(28)} (кэш, досье обновлено)`);
        continue;
      }
      pages.push({ id, present: true });
      rows.push(`${id.padEnd(28)} (кэш)`);
      continue;
    }
    try {
      const external = EXTERNAL[id];
      const title = external?.title ?? (await findPage(name));
      if (!title) {
        // Страницы нет — карточка всё равно нужна: данные для синтеза берём
        // из игры (профиль каста + измерения), а не оставляем пустоту.
        const voice = composeVoice((await loadCast(id))?.profile ?? null, await loadCast(id));
        const page: WikiPage = {
          id,
          title: name,
          ...(voice ? { voice } : {}),
          source: {
            kind: "game",
            note: "вики-страницы нет — проверено на warhammer40k.fandom.com и roguetrader.wh40k.wiki; источник — реплики каталога",
          },
          words: 0,
          infobox: [],
          lead: "",
          fetchedAt,
        };
        writeFileSync(target, renderPage(page), "utf8");
        pages.push({ id, present: true });
        rows.push(`${id.padEnd(28)} нет вики → карточка из игры`);
        continue;
      }
      const host = external?.host ?? SITE;
      // Вики может ответить 403 (Cloudflare на roguetrader.wh40k.wiki): не падаем —
      // собираем карточку из игры, как и при отсутствии страницы.
      let fetched: { info: WikiInfoRow[]; lead: string } | null = null;
      try {
        fetched = await fetchPage(host, title);
      } catch (error) {
        const voice = composeVoice((await loadCast(id))?.profile ?? null, await loadCast(id));
        const page: WikiPage = {
          id,
          title: name,
          ...(voice ? { voice } : {}),
          source: {
            kind: "game",
            note: `вики-страницы нет или она недоступна (${String(error).slice(0, 40)}); источник — реплики каталога`,
          },
          words: 0,
          infobox: [],
          lead: "",
          fetchedAt,
        };
        writeFileSync(target, renderPage(page), "utf8");
        pages.push({ id, present: true });
        rows.push(`${id.padEnd(28)} вики недоступна → карточка из игры`);
        continue;
      }
      const { info, lead } = fetched;
      const note = external?.note ?? SOURCE_NOTES[id];
      const voice = composeVoice((await loadCast(id))?.profile ?? null, await loadCast(id));
      const page: WikiPage = {
        id,
        title,
        ...(voice ? { voice } : {}),
        source: {
          kind: "wiki",
          url: `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
          note: note ?? LICENSE_NOTE,
        },
        words: lead.split(/\s+/).length,
        infobox: info,
        lead: lead.slice(0, 5000),
        fetchedAt,
      };
      writeFileSync(target, renderPage(page), "utf8");
      pages.push({ id, present: true });
      rows.push(`${id.padEnd(28)} ${String(page.words).padStart(5)} слов  бокс=${info.length}`);
    } catch (error) {
      pages.push({ id, present: false });
      rows.push(`${id.padEnd(28)} ОШИБКА ${String(error).slice(0, 60)}`);
    }
  }

  writeFileSync(join(OUT, "index.mts"), renderIndex(pages), "utf8");
  console.log(rows.join("\n"));
  console.log(`\nреестр: ${join(OUT, "index.mts")}`);
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
