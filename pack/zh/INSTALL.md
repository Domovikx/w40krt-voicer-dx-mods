# Установка пака zh

1. Скопировать СОДЕРЖИМОЕ `pack/zh/` (всё, кроме `manifest.json` и этого файла)
   в `<мод>/Localization/zh/` — там окажутся `<Cast>/*.opus` и `mappings/*.json`.
   Проще: `powershell -File tools/pack_install.ps1 -PackDir pack/zh`.
2. В настройках мода в UMM выбрать язык `zh`.

Фраз: 346, записей в mappings: 693, размер: 17.6 МБ.
Одна фраза = один файл; внутри — все её части разными голосами.
