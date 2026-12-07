# Профили персонажей для генерации голоса

Решение 2026-12-07: **голос собирается из проверяемого профиля**, а не из
придуманной строки. Профиль живёт в контракте (`data/casts/voices/<Id>/<Id>.mts`),
а текст промпта **выводится** из него (`data/casts/design.mts`) — чтобы описание
и параметры не разъезжались.

---

## 1. Что входит в профиль

| Поле | Зачем | Откуда |
| --- | --- | --- |
| `role` | кто это: сенешаль, навигатор, ассасин | вики / игра |
| `ageBand` | `young` / `adult` / `mature` / `elder` / `ageless` — **параметр голоса**, не канонический возраст | вики-текст, роль, манера реплик |
| `origin` | происхождение/акцент (Комморра, Фенрис, дом фон Валанциус) | вики |
| `traits.pitch` | низкий / средний / высокий | слух по референсу + вики |
| `traits.tempo` | медленный / размеренный / быстрый | манера речи |
| `traits.timbre` | «сухой», «бархатный», «плоский» — для **ревью** | слух |
| `traits.manner` | «спокойная власть», «лихорадочная», «насмешливая» | вики/игра |
| `sources` | ссылки, откуда взято | обязательно |
| `status` | `verified` (есть источник) / `draft` (собрано по игре) | — |

**Пол** берётся не из профиля, а из `data/casts/genders.mts` (источник —
`config/voices.yaml`) — так уже отловлена ошибка «все мужчины» (см. §4).

---

## 2. Как собирается промпт

```ts
designFromProfile(contract)
// An adult male voice, low-pitched, measured pace, clear articulation, natural delivery.
// A young adult female voice, mid-range, slow pace, clear articulation, natural delivery.
// An elderly female voice, low-pitched, slow pace, clear articulation, natural delivery.
```

Правила (из замеров 2026-12-07, `docs/VOICE_ENGINE_RESEARCH_2026-12.md`):

- **никаких** `gravelly / raspy / guttural / roaring / growl / distorted / harsh`
  — эти слова дают шипение (hf-шум 0.23–0.28 против 0.07 у чистых описаний);
  список зашит в `FORBIDDEN_IN_PROMPT`, тест падает, если слово попадёт в промпт;
- низкий тон получаем параметром `pitch: "low"`, а не просьбой «говори низко»;
- хвост `clear articulation, natural delivery` обязателен — тест проверяет его наличие.

---

## 3. Что уже собрано (2026-12-07)

Источники: `warhammer40k.fandom.com` (основная) и `roguetrader.wh40k.wiki`
(DLC-персонажи, которых нет на Fandom).
Кэш — **типизированные модули** `data/wiki/<Id>.mts` + реестр `data/wiki/index.mts`
(версионируются). Каждая карточка несёт готовый блок `voice` (роль, возраст,
черты + **измерения** по нашей озвучке) и ссылку на источник — см.
`docs/VOICE_BRIEF.md`. Типы лежат рядом: `data/wiki/wiki.types.mts`, поэтому
в странице короткий импорт `./wiki.types.mts`. Тянуть заново: `node tools/wiki_fetch.mts`.

Источник — ОДНО поле, без дублей в комментариях:

```ts
source: {
  url: "https://warhammer40k.fandom.com/wiki/Abelard_Werserian",
  note: "CC-BY-SA 3.0, Fandom; берём факты, не текст",   // или оговорка по странице
}
```

`note` — место для честных оговорок: у `Manipulus` там написано, что страница
про фракцию Adeptus Mechanicus, а не про персонажа (поэтому профиль `draft`).

Потребители импортируют реестр, а не читают файлы:

```ts
import { WIKI } from "../wiki/index.mts";
WIKI["Kunrad_Voitvir"]?.lead;      // вводный текст
WIKI[...]?.infobox;                // поля (возраст, принадлежность…)
```

Связь «профиль ↔ источник» стережёт тест: у каждого `verified`-профиля ссылка
в `sources` обязана совпасть с `url` страницы из реестра.

| Каст | Роль | Возраст | Пол | Статус | Тон/темп |
| --- | --- | --- | :--: | --- | --- |
| `Abelard_Werserian` | Сенешаль дома фон Валанциус, бывший офицер Navis Imperialis | mature | M | verified | low/measured |
| `Cassia_Orsellio` | Навигатор флагмана, наследница дома Орселлио | young | F | verified | mid/slow |
| `Heinrix_van_Calox` | Интеррогатор Инквизиции | adult | M | verified | low/measured |
| `Idira_Tlass` | Несанкционированный псайкер | adult | F | verified | mid/brisk |
| `Jae_Heydari` | Контрабандистка и торговка | adult | F | verified | mid/brisk |
| `Kibellah` | Ассасин культа смерти Bloodspun Web | young | F | verified | mid/slow |
| `Kunrad_Voigtvir` | Мастер шёпотов (падший) | adult | M | verified | low/measured |
| `Manipulus` | Магос Адептус Механикус | ageless | M | verified | mid/measured |
| `Marazhai_Aezyrraesh` | Друкхари, аристократ Кабалы | ageless | M | verified | mid/slow |
| `Pasqal_Haneumann` | Техножрец Адептус Механикус | mature | M | verified | mid/slow |
| `Sister_Argenta` | Сестра битвы, Адепта Сороритас | young | F | verified | mid/brisk |
| `Theodora_von_Valancius` | Лорд-капитан дома фон Валанциус | elder | F | verified | low/slow |
| `Trazyn` | Некронский оверлорд, коллекционер | ageless | M | verified | mid/slow |
| `Ulfar` | Космический волк, Адептус Астартес | mature | M | verified | low/measured |
| `Yrliet_Lanaeviss` | Аэльдари-рейнджер | young | F | verified | mid/slow |
| `Eogann` | Генетор-экстремис, техножрец-спутник (в игре — Eogunn Februs) | adult | M | verified | mid/measured |
| `Solomon_Antar` | Проктор Адептус Арбитес, следователь | adult | M | verified | low/measured |
| `Manipulus` | Техножрец (архетип Manipulus) — пул, не именной персонаж | ageless | M | pool | mid/measured |
| `Narrator` | Рассказчик игры | adult | M | pool | low/measured |
| `Generic_Male_NPC` | Пул мужских NPC | adult | M | pool | mid/measured |
| `Generic_Female_NPC` | Пул женских NPC | adult | F | pool | mid/measured |
| `Psyker_NPC` | Пул псайкеров | adult | M | pool | mid/measured |
| `Seneschal_NPC` | Пул сенешалей/офицеров | mature | M | pool | low/measured |
| `Smuggler` | Пул контрабандистов | adult | M | pool | mid/brisk |

**16 `verified` + 7 `pool`, `draft` — 0.** Дыр не осталось:

- `Eogann` оказался **Eogunn Februs** (генетор-компаньон из DLC) — страница нашлась
  на второй вики `roguetrader.wh40k.wiki` (её нет на Fandom);
- `Manipulus` — не именной персонаж, а **архетип техножреца** (`OriginCompanionOnly`),
  поэтому `pool`, а не «недоделанный профиль»;
- `Solomon_Antar` страницы не имеет ни на одной вики — карточка создана с
  `source.kind: "game"` и полным блоком `voice` (измерено: F0 92 Гц, темп 12.9),
  а роль он называет сам:
  «Я, проктор Соломон Антар, свидетельствую союзу Вольного Торговца и Адептус
  Арбитес» — источником стали 701 реплика из каталога (проверка: `sources:
  ["игра: 701 реплика каталога (анализ 2026-12-07)"]`).

---

## 4. Пойманные ошибки

**2026-12-07 — «все мужчины».** Скаффолд контрактов читал `gender` из каталога,
а в каталоге реплик этого поля нет (ключи: `description`, `name`, `phrases`,
`skip_voicing`, `sound_keys`, `total_phrases`). Итог: Теодора, Кассия, Идира,
Джаэ, Кибелла, Арджента, Йрлиет стали мужчинами.

Починка: пол берётся из `config/voices.yaml` (кодоген `data/casts/genders.mts`,
51 имя), тест падает при расхождении. **Молчаливый дефолт — это баг.**

---

## 5. Чего в профиле пока нет (следующие итерации)

1. **Точный возраст** — вики его почти не даёт. `ageBand` выведен по роли и
   манере; если понадобится точнее, источники: арт персонажа, официальные
   описания DLC, реплики о возрасте в игре (поиск по корпусу: «год», «десятилетия»).
2. **Акцент** — `origin` записан, но в промпт не идёт: акцент в TTS — риск
   получить карикатуру. Проверять отдельным A/B (например, Комморра у Маражая).
3. **Эмоциональный диапазон** — сейчас один базовый тон на персонажа. Для сцен
   с яростью/страхом нужен `emotion` параметр (в VoxCPM2 — префикс `(<emotion>)`
   к тексту). Модель: добавить `emotions?: string[]` в профиль, применять на
   уровне фразы, а не персонажа.
4. **Дикция/дефекты** (Тразын «металлический», Манипулус «синтетический») —
   записаны в `timbre`, но в EN-промпт не попадают. Проверить: добавляет ли это
   качества или снова даёт «грязь».

## 6. Как пополнить профиль

```bash
node tools/wiki_fetch.mts          # обновить кэш выжимок (data/build/wiki/)
# открыть data/build/wiki/<Id>.md, взять роль/характер
# заполнить profile в data/casts/voices/<Id>/<Id>.mts
npm run verify                     # tsc + стражи (роль, источник, статус, запрещённые слова)
```
