# Доставка мода и пака озвучки

Как мод и пак попадают в игру, как обновляются и удаляются. Всё ниже — по фактическому
коду репозитория (`runtime/`, `tools/`, `pack/`) и по проверенной установке на машине
владельца (проверка 2026-12-11). Оценки и планы, которые ещё не реализованы, помечены явно.

---

## 1. Что куда ставится

Два независимых артефакта: **мод** (код, ставится через UnityModManager) и **пак озвучки**
(данные, кладётся в папку мода).

Папка мода (UMM):

- путь: `%USERPROFILE%\AppData\LocalLow\Owlcat Games\Warhammer 40000 Rogue Trader\UnityModManager\W40KRTAudioDirectMod`
  (`tools/pack_install.ps1:28`);
- имя папки задаёт UMM по `Id` из `runtime/Info.json:2` (`W40KRTAudioDirectMod`); `Id`
  переименовывать нельзя — иначе у пользователей отвалятся настройки и появится дубль мода
  (`AGENTS.md`, «Нейминг и бренд»);
- требование к UMM: `ManagerVersion 0.25.0` (`runtime/Info.json:5`); точка входа
  `W40KRTAudioDirectMod.Main.Load` (`runtime/Info.json:7`).

Что лежит в папке мода:

- `Info.json` — паспорт мода для UMM (Id, версия, точка входа);
- `W40KRTAudioDirectMod.dll` — сам мод;
- `Concentus.dll` + `System.Buffers.dll`, `System.Memory.dll`, `System.Numerics.Vectors.dll`,
  `System.Runtime.CompilerServices.Unsafe.dll` — зависимости плеера Opus (`runtime/compile.bat:20-22`);
- `Settings.xml` — настройки UMM, файл создаёт и переписывает сам мод (`runtime/Settings.xml`,
  `Settings.Save`);
- `Localization\<lang>\` — пак озвучки: подпапки кастов с `<guid>.opus` и `mappings\*.json`
  (`runtime/Main.cs:50`, `runtime/Main.cs:1044`);
- `usage_stats.json`, `speaker_stats.json`, `trigger_debug.log` — данные и логи, появляются
  только при включённых флагах статистики/лога (`runtime/Main.cs:115-131`).

Как мод находит пак:

- корень языка = `<папка мода>\Localization\<settings.Language>\` (`runtime/Main.cs:50`,
  `runtime/Main.cs:1024`);
- внутри — `mappings\*.json` (если папки `mappings` нет, читается один файл `mappings.json`,
  `runtime/Main.cs:1053`) и аудио по подпапкам кастов;
- второй языковой корень работает как fallback: если основной `ruRU_cosy`, fallback —
  `ruRU`, и наоборот; для любого другого значения (например `ru`) fallback — `ruRU_cosy`
  (`runtime/Main.cs:1025-1027`); записи fallback добавляются только для
  текстов, которых нет в основном языке (`runtime/Main.cs:1066-1087`).

Зачем `Concentus.dll` и зависимости:

- звук в паке — Opus, а `mciSendString` (старый путь проигрывания WAV) Opus не умеет;
  `OpusPlayer` декодирует Opus в `float[]` через Concentus и играет через `AudioSource`
  (`runtime/OpusPlayer.cs:6,12-20`, `runtime/Main.cs:1248-1253`);
- Concentus использует Span-API, поэтому нужны `System.Memory`/`System.Buffers`/
  `System.Numerics.Vectors`/`System.Runtime.CompilerServices.Unsafe` — без них мод падает
  при первом же opus-файле (`runtime/W40KRTAudioDirectMod.csproj:12-14`, `runtime/compile.bat:20-22`);
- зависимости копируются в папку мода рядом с DLL, `CopyLocalLockFileAssemblies=true`
  (`runtime/W40KRTAudioDirectMod.csproj:14`).

---

## 2. Сборка мода

- Команда: `runtime\compile.bat` (`runtime/compile.bat:10` → `dotnet build W40KRTAudioDirectMod.csproj -c Release`).
- Почему не старый `csc 4.0.30319`: он знает только C# 5, не умеет Span-API Concentus и
  путается в type-forwarding Unity-фасада `netstandard` (`runtime/compile.bat:3-6`,
  `runtime/W40KRTAudioDirectMod.csproj:2-4`).
- Цель сборки — `netstandard2.1`, `LangVersion latest`, `Nullable disable`
  (`runtime/W40KRTAudioDirectMod.csproj:6-9`); Unity в игре собрана под netstandard 2.1,
  поэтому ссылки идут на её фасады `UnityEngine*`, `0Harmony`, `UnityModManager`
  (`runtime/W40KRTAudioDirectMod.csproj:28-37`), а не на пакеты.
- Файлы исходников перечислены явно: `Main.cs`, `OpusPlayer.cs`
  (`runtime/W40KRTAudioDirectMod.csproj:18-21`); новый файл надо добавлять и сюда, и в
  старые `csc`-проверки (`runtime/_check.bat`, `runtime/check_build.bat`).
- Что попадает в `runtime/` (она же содержимое папки мода): `W40KRTAudioDirectMod.dll`
  (`runtime/compile.bat:19`) и шесть зависимостей из `bin\Release` (`runtime/compile.bat:20-22`).
  `Info.json` и `Settings.xml` не пересобираются — лежат там же как есть.
- Проверка «старым» компилятором осталась как страховка от синтаксиса новее C# 5:
  `runtime/_check.bat`, `runtime/check_build.bat` собирают в `tmp_check.dll` через `csc`.

---

## 3. Сборка пака

Команда (из корня репозитория):

```bash
node tools/pack_build.mts --parts tmp/build/parts.ru.jsonl --audio tmp/phrases/ru/final --lang ru
```

(`tools/pack_build.mts:14-16`, разбор аргументов — `tools/pack_build.mts:55-61`.)

Что делает сборка:

- один файл на **фразу**: `<guid>.opus`, внутри — все части фразы разными кастами,
  склеенные заранее (`tools/pack_build.mts:4-8`);
- кодирует WAV из `--audio` в Opus 24 кбит/с, 48 кГц, mono через внешний `ffmpeg`
  (`tools/pack_build.mts:103-116`, параметры — `data/audio.mts:25-31`); `ffmpeg` должен быть
  в `PATH`;
- пишет атомарно: сначала `<guid>.opus.part`, потом `rename`
  (`tools/pack_build.mts:101-102,117-118`) — битый файл в пак не попадёт;
- раскладка пака = СОДЕРЖИМОЕ папки языка: `pack/<lang>/<Cast>/<guid>.opus`
  (`tools/pack_build.mts:90-99`). Ни `Localization/`, ни второго `<lang>` внутри нет —
  куда копировать, написано в `manifest.install`;
- mappings шардируются по касту: `pack/<lang>/mappings/<Cast>.json`,
  формат `{"version":1,"entries":[{"t":<текст>,"w":<путь>}]}`
  (`tools/pack_build.mts:147-166`);
- на одну фразу — N+1 записей (текст каждой части + вся фраза), все на один файл
  (`tools/pack_build.mts:122-144`, `docs/ARTIFACTS.md:93-103`);
- фразы с подстановкой имени игрока ключей не получают вообще (`tools/pack_build.mts:125-128`);
- чистит хвосты прошлых сборок: старую раскладку, пустые шарды, аудио без фразы
  (`tools/pack_build.mts:156-159,168-203`);
- mappings и manifest — это JSON, потому что их читают мод (C#, Newtonsoft) и установщик
  (PowerShell); `.mts` — только для данных проекта (каталог, касты), см. `pack/README.md`;
- `manifest.json` и `INSTALL.md` генерируются в `pack/<lang>/`
  (`tools/pack_build.mts:205-230`).

Раскладка пака:

```
pack/ru/
  manifest.json          # lang: "ru", install: "Localization/ru"
  INSTALL.md
  <Cast>/<guid>.opus
  mappings/<Cast>.json
```

`manifest.json` — единственное место, где написано «что это за пак»:

- `pack`, `lang` — имя и код языка (`tools/pack_build.mts:206,208`);
- `install` — куда копировать содержимое пака, относительно папки мода
  (`Localization/<lang>`, `tools/pack_build.mts:207`);
- `version` — **жёстко зашито `0.1.0`** (`tools/pack_build.mts:207`), автоматического
  бампа нет; `built` — ISO-время сборки (`tools/pack_build.mts:209`);
- `engine` — тоже литерал `voxcpm2` (`tools/pack_build.mts:210`);
- `phrases` — сколько фраз реально попало (файлов), `mappingEntries` — записей в mappings,
  `bytes` — суммарный размер опусов, `incomplete` — сколько фраз из `--parts` осталось без
  аудио (`tools/pack_build.mts:211-216,85-88`);
- `audio` и `mappings` — пути от корня пака (`tools/pack_build.mts:214-215`);
- `hashes` — **только на mappings**, `sha256:` + путь от корня пака
  (`tools/pack_build.mts:150-166`): аудио (гигабайты) хешами не покрыто.

Фактический пак пролога (`pack/ru/manifest.json`): 352 фразы, 713 записей, 18 111 408 байт,
`incomplete: 35364`, 7 шардов; на диске — 19 МБ, `pack/ru/INSTALL.md:7`.

### Гоча: что означает `w` в mappings

- `w` — путь **ОТНОСИТЕЛЬНО папки языка**, а не от корня мода и не от корня пака:
  `w = "<Cast>/<guid>.opus"` (`tools/pack_build.mts:94-97`).
- Мод склеивает `localizationDir + w`, где `localizationDir` уже заканчивается на
  `...\Localization\<Language>\` (`runtime/Main.cs:50`, `runtime/Main.cs:928`,
  `runtime/Main.cs:1205`).
- Если в `w` попадёт префикс `Localization/ru/...` (как в манифесте!), мод будет искать
  `<мод>\Localization\ru\Localization\ru\...` и не найдёт **ни одного** файла — при этом
  аудио физически на месте. Симптом: «записей 713, нет файлов 713».
- У манифеста база другая: его `audio`/`mappings`/`hashes` считаются от **корня пака**
  (`tools/pack_build.mts:164,214-215`). Две разные базы в одном паке — не путать.

---

## 4. Установка пака

Штатный путь — `tools/pack_install.ps1`:

```bash
powershell -ExecutionPolicy Bypass -File tools/pack_install.ps1 -PackDir pack/ru
```

(`tools/pack_install.ps1:22-24`.)

Параметры (`tools/pack_install.ps1:26-31`):

- `-PackDir` — папка пака, по умолчанию `..\pack\ru` рядом со скриптом;
- `-ModDir` — папка мода, по умолчанию стандартная установка UMM для Rogue Trader;
- `-Force` — ставить даже при запущенной игре (файлы могут быть заняты, и замена не пройдёт);
- `-DryRun` — ничего не менять, только показать, что было бы сделано.

Порядок работы скрипта:

1. Проверки пака: есть `manifest.json`, в нём есть `lang`, есть `Localization\<lang>`,
   в ней хотя бы один `.opus` (`tools/pack_install.ps1:45-57`). Скрипт печатает язык,
   число фраз, число opus и размер в МБ (`tools/pack_install.ps1:58-59`).
2. Проверки папки мода: папка существует, иначе «поставь мод через UMM»; отсутствие DLL —
   предупреждение, не отказ (`tools/pack_install.ps1:62-64`).
3. «Закрой игру»: ищется процесс по маске `*Rogue*Trader*`; если найден — выход с понятным
   сообщением и PID (`tools/pack_install.ps1:67-70`). Это нужно потому, что запущенная игра
   держит файлы пака локом.
4. Staging: чистится `Localization\<lang>.staging`, в неё копируется содержимое
   `Localization\<lang>` пака (`tools/pack_install.ps1:73-80`).
5. Проверка хешей и количества: каждый файл из `manifest.hashes` сверяется по sha256
   **в исходном паке** (`tools/pack_install.ps1:83-93`), затем число `.opus` в staging
   сравнивается с числом в паке (`tools/pack_install.ps1:96-97`). То есть побайтово
   подтверждаются только mappings, а скопированное аудио — по количеству.
6. `-DryRun`: печатает «заменил бы … на staging (N файлов)», удаляет staging, выходит с 0
   (`tools/pack_install.ps1:99-103`).
7. Замена: текущая папка языка уезжает в `Localization\<lang>.old`, staging встаёт на её
   место; до 5 попыток с паузой 2 с, при неудаче backup возвращается назад
   (`tools/pack_install.ps1:105-123`). В конце backup удаляется, печатается путь и число
   файлов (`tools/pack_install.ps1:124-128`).

Ручной путь (fallback, если PowerShell недоступен):

- скопировать СОДЕРЖИМОЕ `pack/<lang>` (всё, кроме `manifest.json` и `INSTALL.md`)
  в `<мод>/Localization/<lang>/` — ровно то, что делает установщик по `manifest.install`
  (`pack/ru/INSTALL.md:3-6`);
- в настройках мода в UMM выставить язык, **совпадающий с именем папки**
  (`pack/ru/INSTALL.md:5`, `runtime/Main.cs:50`);
- вручную ничего не переименовывать «на глаз»: имя папки — это значение `Language`
  в `Settings.xml`.

Гоча имени папки (проверено на текущей установке):

- пак собирается с `lang: "ru"` (`pack/ru/manifest.json:4`), установщик кладёт его в
  `Localization\ru` (`tools/pack_install.ps1:73`);
- мод читает `Localization\<settings.Language>` (`runtime/Main.cs:50`);
- значение по умолчанию — `ru` (`runtime/Main.cs:17`), и переключатель языка строит список
  из фактических папок `Localization\` — то есть пак, положенный в `Localization
u`,
  виден и выбирается без ручных правок;
- на машине владельца в `Settings.xml` стоит `Language=ru` — поэтому пак `Localization\ru`
  сейчас и работает;
- `docs/ARTIFACTS.md:170-174` утверждает, что установщик переименовывает `ru → ruRU` по
  `VOICE_LANG_TO_GAME`; в `tools/pack_install.ps1` такого переименования нет. Пока это так,
  после установки папка языка и `Language` в настройках обязаны совпадать, иначе мод
  покажет «нет файлов» на всём паке.

---

## 5. Обновление и удаление

Обновление:

- повторный запуск `tools/pack_install.ps1` идемпотентен: staging и backup чистятся перед
  работой (`tools/pack_install.ps1:75,107`), папка языка заменяется целиком
  (`tools/pack_install.ps1:112-113`);
- инкрементального обновления нет: копируется и заменяется весь пак, а не изменённые файлы
  (сравнение sha256 используется для проверки, не для выборочного копирования,
  `tools/pack_install.ps1:83-93`);
- при замене «старая версия» временно живёт как `Localization\<lang>.old` и удаляется после
  успеха (`tools/pack_install.ps1:106,124`);
- если замена не удалась, скрипт возвращает backup на место и падает с «закрой игру»
  (`tools/pack_install.ps1:115-123`).

Удаление:

- удалять только папку языка: `<мод>/Localization/<lang>/` — это ровно то, что ставит
  установщик (`tools/pack_install.ps1:73`). Ручной аналог — удалить эту папку;
- если остались `.staging` / `.old` от прерванной установки — их тоже можно удалить, это
  временные копии (`tools/pack_install.ps1:74,106`);
- после удаления папки мод продолжает работать: mappings просто не загрузятся, страница
  покажет ноль фраз и файлов, игра не падает (`runtime/Main.cs:863-896`).

Чего не трогать:

- `Settings.xml` — настройки пользователя, включая `Language`; после удаления язык
  сбрасывается на `ru` (наш пак), но выбранный пользователем язык перезаписывать не надо
  (`runtime/Main.cs:17,50`);
- `usage_stats.json`, `speaker_stats.json`, `trigger_debug.log` — данные и логи пользователя,
  они не часть пака (`runtime/Main.cs:120,147`);
- другие языковые папки в `Localization\` — мод их перечисляет и использует fallback
  (`runtime/Main.cs:871,899-912`); установщик пишет только в `<lang>` и его временные копии
  (`tools/pack_install.ps1:73-74,106`);
- сейвы игры и чужие моды — установщик вообще не выходит за пределы папки мода
  (`tools/pack_install.ps1:73-124`).

---

## 6. Версии и проверки

Где смотреть версию:

- версия мода — `runtime/Info.json:10` (`Version: 0.0.2`), её показывает UMM в списке модов;
- версия пака — `manifest.json` (`version`, `built`, `phrases`, `mappingEntries`, `bytes`),
  `pack/ru/manifest.json:3-9`; помним, что `version` пока литерал `0.1.0` и руками не
  бампается (`tools/pack_build.mts:207`);
- установщик печатает сводку пака перед установкой (`tools/pack_install.ps1:58-59`) и путь с
  числом файлов после (`tools/pack_install.ps1:127`);
- страница мода показывает **не версию пака**, а факты с диска: язык и его папку, языковые
  папки, число фраз в mappings, число `.opus` на диске, счётчики
  «сыграно / пропущено / файл не найден» (`runtime/Main.cs:870-887`);
- `manifest.json` установщик в папку мода не копирует (копируется только содержимое
  `Localization\<lang>`, `tools/pack_install.ps1:79`), и мод его сейчас не читает — версию
  пака смотреть в архиве/папке пака, а не в игре.

Что проверять перед релизом:

- `runtime\compile.bat` завершился `Compiled successfully`
  (`runtime/compile.bat:24-26`), DLL новее исходников;
- `node tools/pack_build.mts …` отработал с кодом 0 (код 1, если не закодировано ни одной
  фразы, `tools/pack_build.mts:238`) и напечатал число фраз/МБ/записей/шардов
  (`tools/pack_build.mts:232-237`);
- `manifest.json` содержит `hashes` на все существующие шарды и `incomplete` — осознанное
  число (`tools/pack_build.mts:150-166,216`);
- `tools/pack_install.ps1 -DryRun` проходит без ошибок и печатает ожидаемое число файлов
  (`tools/pack_install.ps1:99-103`);
- после установки на странице мода «Проверить файлы пака» даёт
  «отсутствующих файлов нет» (`runtime/Main.cs:918-947`).

Минимальный e2e-чеклист (то, что уже можно прогнать сегодня):

1. Собрать мод (`runtime\compile.bat`) и пак (`tools/pack_build.mts`).
2. `-DryRun` установщика: доходит до «DRY RUN: заменил бы …», ничего не меняя.
3. Реальная установка: «готово: <путь> · файлов N» (`tools/pack_install.ps1:127`).
4. Повторная установка поверх: тот же результат, без `.staging`/`.old` после завершения
   (идемпотентность, `tools/pack_install.ps1:75,107,124`).
5. Запустить игру, в настройках мода включить «Подробный лог срабатываний»
   (`runtime/Main.cs:816-825`), поговорить с NPC.
6. В `trigger_debug.log` (в папке мода, `runtime/Main.cs:120`) должны появиться строки
   `BARK play wav=…` / `TEXT play wav=…` (`runtime/Main.cs:1135,1178`), а не только
   `skip-cooldown` (`runtime/Main.cs:1130,1172`); в диалоге — `DIALOG cue guid=…`
   (`runtime/Main.cs:1322-1323`).
7. На странице мода «Пак и проверка…» (`runtime/Main.cs:848`) нажать «Проверить файлы пака»:
   отсутствующих файлов нет; счётчики «сыграно» растут, «файл не найден» — нет.
8. Критерий приёмки задачи: **в игре слышен голос, а в логе `play`, а не missing**
   (`indie-ops/tasks/2026-12-12-mod-delivery-installer.md:19-20`).

---

## 7. Известные ограничения на сегодня

- **Пак только Opus.** Сборка кодирует исключительно `.opus` (`tools/pack_build.mts:94-116`),
  установщик требует хотя бы один `.opus` и отказывается ставить пак без них
  (`tools/pack_install.ps1:55-56`). Старые WAV-пакы мод всё ещё проигрывает через `mciSendString`
  (`runtime/Main.cs:1256-1274`), но новый установщик их не ставит.
- **Страница мода — внутри настроек UMM, без отдельного `GUI.Window`.** UMM вызывает
  `OnGUI` мода внутри `BeginScrollView`, поэтому окно было бы обрезано и поехало бы со
  скроллом (`runtime/Main.cs:858-862`, `tmp/research/umm-page.md:25-27`). Страница живёт
  как вторая «вкладка» панели: кнопка «Пак и проверка…» → «< Назад».
- **Полный RU ≈ 1,25 ГБ** (`indie-ops/tasks/2026-12-12-mod-delivery-installer.md:50`); в
  документации оценки того же порядка: ~1,2 ГБ на язык в Opus 24 кбит/с (`docs/I18N.md:91`),
  1,5 ГБ вместо 48,5 ГБ WAV (`data/audio.mts:7-8`). Пилотный пак пролога — 19 МБ / 352 фразы
  (`pack/ru/manifest.json`).
- **Хешируются только mappings** (`tools/pack_build.mts:150-166`); аудио проверяется по
  наличию и количеству (`tools/pack_install.ps1:96-97`, `runtime/Main.cs:918-947`). Побайтовой
  проверки гигабайтов аудио нет ни в установщике, ни в моде.
- **Версия пака не видна в игре:** `manifest.json` не копируется установщиком и не читается
  модом (см. §6); `version` в сборке — литерал `0.1.0`.
- ~~Имя папки языка должно совпадать с `Language` в настройках~~ — исправлено 2026-12-11:
  язык по умолчанию `ru`, список языков в GUI строится из папок `Localization\`
  (`runtime/Main.cs`).
- **Обновление — только целиком:** папка языка заменяется полностью, инкрементальной
  докачки/частичного обновления нет (§5).
- **Установка требует PowerShell и (по умолчанию) закрытой игры** (`tools/pack_install.ps1:26-31,67-70`);
  подпись/SmartScreen и упаковка в архив — отдельная задача (вне рамок
  `indie-ops/tasks/2026-12-12-mod-delivery-installer.md:71-76`).
