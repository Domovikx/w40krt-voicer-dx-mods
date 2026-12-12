# Воспроизведение Opus в игре

Дата: 2026-12-12. Решение: **BASS + bassopus** (нативные DLL), с двумя запасными путями.

## Почему это вообще проблема

У Rogue Trader **выключено Unity-аудио**: `AudioSettings.outputSampleRate == 0`,
`AudioClip.Create(...)` отдаёт клип с 0 сэмплов, `AudioSource.Play()` не играет. Проверено ботом
2026-12-11 (`TEST state: samples=0 outRate=0`). Поэтому обычный путь Unity-мода «AudioClip из
файла» невозможен, а WAV-пак — это ≈12 ГБ вместо ≈1,25 ГБ opus.

## Что сравнили

- **BASS + bassopus** — нативный стриминг Ogg Opus. Создание потока из памяти ~0,2 мс, звук через
  20–50 мс, `BASS_Init` один раз ~30–37 мс. Лицензия: BASS «free for non-commercial», BASSOPUS
  «free to use with BASS»; DLL разрешено распространять в архиве мода, ключ не нужен. +246 КБ
  (`bass.dll` 163 КБ, `bassopus.dll` 83 КБ, x64, подписаны Un4seen).
- **Concentus (managed) → winmm waveOut** — без новых зависимостей, но декодируется ВЕСЬ файл до
  старта: замер **355 мс** на 19-секундной реплике. Работает, оставлен первым fallback'ом.
- **MCI + временный WAV** — работало раньше; требует записи файла на диск. Оставлено последним
  fallback'ом.
- **Media Foundation** — Opus-кодек в Windows есть, но **демуксера Ogg нет**: `.opus`/`.ogg` дают
  `MF_E_UNSUPPORTED_BYTESTREAM_TYPE`. Работает только контейнер WebM/MP4, то есть требует
  переупаковки пака. Отклонено.
- **Wwise (AkSoundEngine) внешние источники** — **невозможно без пересборки банков** (ресёрч
  2026-12-12): external source требует заранее собранного в Wwise события с плагином External
  Source, а файл обязан быть `.wem`, не `.opus`. Проверены ВСЕ 477 банков игры (26 россыпью + 451
  внутри `Packages/*.pck`): 71 494 sound-объекта, 18 576 событий, **EXTERNAL_SOURCE = 0**; кодеки
  только Vorbis/ADPCM/PCMEX/Silence. Версия игры — Wwise 2022.1 (bank version 145), свой банк
  грузить можно (`LoadBank`/`LoadBankMemoryView` в биндинге есть), но это и есть пересборка банков
  в Wwise-авторинге. Для произвольного opus не годится; Wwise остаётся только ради игрового микса
  (ducking), и тогда нужен свой банк с одним событием.

## Как работает сейчас

Порядок в `Main.PlayClip` для `.opus`:

1. **BASS** — `BASS_StreamCreateFile(mem=true, MEMCOPY)` + `BASS_ChannelPlay`;
2. если BASS не поднялся — **Concentus → waveOut** (декод в память, буферы по 100 мс);
3. если и waveOut не открылся — **Concentus → WAV → MCI**.

**Подтверждено на слух владельцем 2026-12-12** — реплика из mappings прозвучала в игре через BASS.

Замер (бот, живая игра):

```
первый вызов: 208 мс  (LoadLibrary + BASS_Init + загрузка плагина — один раз за сессию)
второй вызов:   0 мс  (создание потока и старт)
```

## Что лежит рядом с модом

```
<mod>/bass.dll        163 КБ  — ядро BASS (x64)
<mod>/bassopus.dll     83 КБ  — плагин Ogg Opus (x64)
```

Порядок загрузки обязателен: `bass.dll` → `bassopus.dll` → `BASS_Init` → `BASS_PluginLoad`.
Иначе `LoadLibrary(bassopus)` падает на отсутствующей зависимости.

## Проверка

```powershell
powershell -ExecutionPolicy Bypass -File tools/e2e_game.ps1
```

Бот поднимает окно игры, отправляет `Ctrl+Shift+F7` (дебаг-хоткей мода при «Подробном логе»),
читает `trigger_debug.log` и проверяет `bass=True`. Хоткей не F9/F5 — в игре это quickload/quicksave.

## Риски

- **Антивирус/SmartScreen** на две нативные DLL в архиве мода — самый вероятный источник жалоб;
  оба файла подписаны Un4seen, хеши зафиксированы в `tmp/research/opus-bass.md`.
- **Устройство вывода**: BASS инициализируется на устройстве по умолчанию и не знает о Wwise;
  при смене устройства в игре может понадобиться `BASS_Free` + `BASS_Init` (пока не реализовано).
- Несколько одновременных реплик: BASS играет один поток за раз (как и старый мод); наложение
  барков — отдельная задача.
