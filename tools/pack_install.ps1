<#
.SYNOPSIS
  Установка пака озвучки W40KRT в папку мода (UnityModManager).

.DESCRIPTION
  Копирует `pack/<lang>/Localization/<lang>` в `<мод>/Localization/<lang>`:
  staging → проверка хешей из manifest.json → атомарная замена с ретраями.
  Если игра запущена, файлы держатся локом — установщик просит закрыть игру.

.PARAMETER PackDir
  Папка пака (по умолчанию `pack/ru` рядом со скриптом).

.PARAMETER ModDir
  Папка мода. По умолчанию — стандартная установка UMM для Rogue Trader.

.PARAMETER Force
  Ставить, даже если игра запущена (обычно не нужно).

.PARAMETER DryRun
  Ничего не менять: показать, что было бы сделано.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools/pack_install.ps1 -PackDir pack/ru
#>
[CmdletBinding()]
param(
    [string]$PackDir = (Join-Path $PSScriptRoot "..\pack\ru"),
    [string]$ModDir = (Join-Path $env:USERPROFILE "AppData\LocalLow\Owlcat Games\Warhammer 40000 Rogue Trader\UnityModManager\W40KRTAudioDirectMod"),
    [switch]$Force,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

function Fail([string]$message) {
    Write-Host "ОШИБКА: $message" -ForegroundColor Red
    exit 1
}

function Get-Sha256([string]$path) {
    (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash.ToLower()
}

# ── 1. Пак и манифест ───────────────────────────────────────────────────────
$PackDir = (Resolve-Path -LiteralPath $PackDir).Path
$manifestPath = Join-Path $PackDir "manifest.json"
if (-not (Test-Path -LiteralPath $manifestPath)) { Fail "нет manifest.json в $PackDir" }

$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$lang = $manifest.lang
if (-not $lang) { Fail "в манифесте нет lang" }
# Раскладка пака = содержимое папки языка; куда копировать — говорит manifest.install.
$installRel = $manifest.install
if (-not $installRel) { $installRel = "Localization/$lang" }
$srcLangDir = $PackDir

$opusCount = (Get-ChildItem -LiteralPath $srcLangDir -Recurse -Filter *.opus | Measure-Object).Count
if ($opusCount -eq 0) { Fail "в паке нет ни одного .opus" }

Write-Host "пак: $PackDir"
Write-Host "язык: $lang · фраз: $($manifest.phrases) · файлов opus: $opusCount · $([math]::Round($manifest.bytes / 1MB, 1)) МБ"

# ── 2. Папка мода ───────────────────────────────────────────────────────────
if (-not (Test-Path -LiteralPath $ModDir)) { Fail "нет папки мода: $ModDir (поставь мод через UMM)" }
$dll = Join-Path $ModDir "W40KRTAudioDirectMod.dll"
if (-not (Test-Path -LiteralPath $dll)) { Write-Host "ВНИМАНИЕ: в папке мода нет DLL — это точно мод?" -ForegroundColor Yellow }

# ── 3. Игра запущена? ───────────────────────────────────────────────────────
$game = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like "*Rogue*Trader*" }
if ($game -and -not $Force) {
    Fail "игра запущена (PID $($game.Id)) — закрой её и повтори (или -Force, но файлы могут быть заняты)"
}

# ── 4. Staging + проверка хешей ────────────────────────────────────────────
$targetDir = Join-Path $ModDir $installRel
$staging = Join-Path $ModDir "$installRel.staging"
if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
New-Item -ItemType Directory -Path $staging | Out-Null

Write-Host "копирую во staging…"
Copy-Item -Path (Join-Path $srcLangDir "*") -Destination $staging -Recurse -Force -Exclude "manifest.json","INSTALL.md"

# Хеши манифеста относятся к mappings; аудио проверяем по количеству.
$checked = 0
if ($manifest.hashes) {
    foreach ($prop in $manifest.hashes.PSObject.Properties) {
        $rel = $prop.Name                      # Localization/<lang>/mappings/<bucket>.json
        $expected = ($prop.Value -replace '^sha256:', '')
        $file = Join-Path $PackDir $rel
        if (-not (Test-Path -LiteralPath $file)) { Fail "манифест ссылается на отсутствующий файл $rel" }
        $actual = Get-Sha256 $file
        if ($actual -ne $expected) { Fail "хеш не совпал: $rel`n  ожидался $expected`n  получен  $actual" }
        $checked++
    }
}
Write-Host "проверено хешей: $checked"

$stagedCount = (Get-ChildItem -LiteralPath $staging -Recurse -Filter *.opus | Measure-Object).Count
if ($stagedCount -ne $opusCount) { Fail "скопировалось $stagedCount из $opusCount файлов" }

if ($DryRun) {
    Write-Host "DRY RUN: заменил бы $targetDir на staging ($stagedCount файлов)" -ForegroundColor Cyan
    Remove-Item -LiteralPath $staging -Recurse -Force
    exit 0
}

# ── 5. Атомарная замена с ретраями ─────────────────────────────────────────
$backup = Join-Path $ModDir "$installRel.old"
if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force }

$done = $false
for ($attempt = 1; $attempt -le 5 -and -not $done; $attempt++) {
    try {
        if (Test-Path -LiteralPath $targetDir) { Move-Item -LiteralPath $targetDir -Destination $backup -Force }
        Move-Item -LiteralPath $staging -Destination $targetDir -Force
        $done = $true
    } catch {
        Write-Host "попытка $attempt не удалась: $($_.Exception.Message)" -ForegroundColor Yellow
        Start-Sleep -Seconds 2
        if ((Test-Path -LiteralPath $backup) -and -not (Test-Path -LiteralPath $targetDir)) {
            Move-Item -LiteralPath $backup -Destination $targetDir -Force
        }
    }
}
if (-not $done) { Fail "не удалось заменить папку (файлы заняты? закрой игру)" }
if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force }

$installed = (Get-ChildItem -LiteralPath $targetDir -Recurse -Filter *.opus | Measure-Object).Count
Write-Host "готово: $targetDir · файлов $installed" -ForegroundColor Green
Write-Host ('в UMM в настройках мода выбери язык "' + $lang + '" и включи мод.')
exit 0
