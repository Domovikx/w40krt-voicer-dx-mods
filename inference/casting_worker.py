"""Кастинг-воркер: единственный разрешённый Python — инференс.

Принимает список заданий (JSON-мост из `tools/prepare_jobs.mts`), грузит
VoxCPM2 ОДИН раз и генерирует WAV по папкам. Никакой логики каталога, вики
или решений здесь нет: пришло задание — вернули файл.

Протокол:
  Задание: {"id","text","prompt"?,"refPath"?,"cfg","steps","outPath"}.
  Если есть "refPath" — режим КЛОНИРОВАНИЯ (голос берётся из референса),
  "prompt" тогда добавляет только стиль. Без "refPath" — режим ДИЗАЙНА.

  stdout — построчный JSON-отчёт по каждому заданию;
  stderr — прогресс и предупреждения;
  выход — `tmp/casting/<cast>/*.wav` (в git не идёт).

Возобновляемо: существующий WAV пропускается (--force чтобы перезаписать).

Запуск:
  C:\\tools\\voxcpm2\\.venv\\Scripts\\python.exe inference\\casting_worker.py \
      --jobs tmp/build/tts-jobs.json [--limit N] [--force] [--device cuda]
"""

from __future__ import annotations

# torchaudio 2.11 читает аудио только через torchcodec, а тому нужны SHARED-DLL
# ffmpeg (gyan-сборка статическая — не подходит). Фикс портирован из воркера
# TSSR (voxcpmworker.py): подключаем каталог shared-сборки до импорта torch.
import os


def _add_ffmpeg_dlls() -> list:
    root = os.environ.get("W40KRT_FFMPEG_SHARED", "C:/tools/ffmpeg-shared")
    handles: list = []
    if not os.path.isdir(root):
        return handles
    for entry in sorted(os.listdir(root), reverse=True):
        bin_dir = os.path.join(root, entry, "bin")
        if os.path.isdir(bin_dir):
            handles.append(os.add_dll_directory(os.path.abspath(bin_dir)))
            return handles
    return handles


_DLL_DIRS = _add_ffmpeg_dlls()

import argparse
import json
import subprocess
import sys
import time
import wave
from pathlib import Path

import numpy as np

MODEL_DIR = r"C:\tools\voxcpm2\models\VoxCPM2"


def gpu_temp_c() -> float | None:
    """Температура GPU (°C) через nvidia-smi; None если недоступна."""
    try:
        res = subprocess.run(
            ["nvidia-smi", "--query-gpu=temperature.gpu", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode != 0:
            return None
        line = res.stdout.strip().splitlines()[0]
        return float(line)
    except Exception:
        return None


def thermal_wait(temp_max: float, temp_resume: float, poll: float = 5.0) -> None:
    """Щадящий режим: если GPU горячее temp_max — ждём, пока остынет до temp_resume."""
    current = gpu_temp_c()
    if current is None or current < temp_max:
        return
    print(
        json.dumps({"stage": "thermal", "temp": round(current, 1), "action": "pause", "resume_at": temp_resume}),
        flush=True,
    )
    while current is not None and current > temp_resume:
        time.sleep(poll)
        current = gpu_temp_c()
    print(
        json.dumps({"stage": "thermal", "temp": None if current is None else round(current, 1), "action": "resume"}),
        flush=True,
    )


def save_wav(path: Path, wav: np.ndarray, sr: int) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    data = np.asarray(wav, dtype=np.float32).reshape(-1)
    pcm = (np.clip(data, -1.0, 1.0) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as fh:
        fh.setnchannels(1)
        fh.setsampwidth(2)
        fh.setframerate(int(sr))
        fh.writeframes(pcm.tobytes())
    return {"sr": int(sr), "sec": round(len(pcm) / sr, 2), "bytes": path.stat().st_size}


_legacy_warned = [False]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", required=True)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--device", default="cuda")
    # Денойзер (штатный ZipEnhancer VoxCPM2) грузится в модель ОДИН раз на прогон,
    # поэтому включаем его, если хотя бы одно задание просит чистку референса —
    # иначе `denoise: true` в задании молча игнорируется (модель без денойзера).
    ap.add_argument("--denoise", action="store_true")
    ap.add_argument("--root", default=".")
    # Щадящий (фоновый) режим — чтобы не греть карту под 100 %:
    # пауза после каждой части и контроль температуры GPU (0 = выключено).
    ap.add_argument("--cooldown", type=float, default=0.0)
    ap.add_argument("--gpu-temp-max", type=float, default=0.0)
    ap.add_argument("--gpu-temp-resume", type=float, default=0.0)
    args = ap.parse_args()

    root = Path(args.root).resolve()
    jobs = json.loads(Path(args.jobs).read_text(encoding="utf-8"))
    if args.limit:
        jobs = jobs[: args.limit]

    needs_denoise = args.denoise or any(bool(job.get("denoise", False)) for job in jobs)

    from voxcpm import VoxCPM

    t0 = time.perf_counter()
    model = VoxCPM.from_pretrained(
        MODEL_DIR,
        load_denoiser=needs_denoise,
        optimize=False,
        device=args.device,
        local_files_only=not needs_denoise,
    )
    sr = int(getattr(model.tts_model, "sample_rate", 48000))
    print(
        json.dumps(
            {"stage": "load", "seconds": round(time.perf_counter() - t0, 1), "jobs": len(jobs), "sr": sr}
        ),
        flush=True,
    )

    done = skipped = failed = 0
    total_audio = 0.0
    t_start = time.perf_counter()
    consecutive_cuda_errors = 0

    for index, job in enumerate(jobs, start=1):
        out = root / job["outPath"]
        if out.exists() and not args.force:
            skipped += 1
            print(json.dumps({"id": job["id"], "status": "skip"}), flush=True)
            continue
        # Два режима: design (промпт в скобках) и clone (референс + стиль).
        # Контракт TTS (data/tts.mts): payload уже собран в TS — скобки воркер
        # НЕ добавляет. Legacy-режим (prompt+text) оставлен с предупреждением,
        # чтобы старые эксперименты не падали, но новые задания несут `payload`.
        if job.get("payload"):
            text = job["payload"]
        elif job.get("prompt"):
            if not _legacy_warned[0]:
                print(json.dumps({"stage": "warn", "message": "job без payload: склейка prompt+text (legacy, собери через data/tts.mts)"}), flush=True)
                _legacy_warned[0] = True
            text = f"({job['prompt']}){job['text']}"
        else:
            text = job["text"]
        ref = root / job["refPath"] if job.get("refPath") else None
        if ref is not None and not ref.exists():
            failed += 1
            print(json.dumps({"id": job["id"], "status": "error", "error": f"нет референса {ref}"}), flush=True)
            continue
        if args.gpu_temp_max > 0:
            thermal_wait(args.gpu_temp_max, args.gpu_temp_resume)
        started = time.perf_counter()
        try:
            wav = model.generate(
                text=text,
                reference_wav_path=str(ref) if ref is not None else None,
                denoise=bool(job.get("denoise", False)),
                cfg_value=float(job.get("cfg", 2.0)),
                inference_timesteps=int(job.get("steps", 10)),
            )
            meta = save_wav(out, wav, sr)
            elapsed = time.perf_counter() - started
            total_audio += meta["sec"]
            done += 1
            consecutive_cuda_errors = 0
            print(
                json.dumps(
                    {
                        "id": job["id"],
                        "status": "ok",
                        "gen": round(elapsed, 2),
                        "audio": meta["sec"],
                        "rtf": round(elapsed / meta["sec"], 2) if meta["sec"] else None,
                        "file": job["outPath"],
                    },
                    ensure_ascii=False,
                ),
                flush=True,
            )
        except Exception as exc:  # noqa: BLE001 — падение одной фразы не должно ронять очередь
            failed += 1
            msg = str(exc)[:300]
            print(json.dumps({"id": job["id"], "status": "error", "error": msg}, ensure_ascii=False), flush=True)
            if args.cooldown > 0:
                time.sleep(args.cooldown)
            # Сломанный CUDA-контекст валит все задания подряд — не молотим вхолостую.
            if "CUDA error" in msg or "CUDA out of memory" in msg:
                consecutive_cuda_errors += 1
                if consecutive_cuda_errors >= 3:
                    print(json.dumps({"stage": "abort", "reason": "3 CUDA-ошибки подряд — остановка батча"}), flush=True)
                    break
            else:
                consecutive_cuda_errors = 0
            continue
        if args.cooldown > 0:
            time.sleep(args.cooldown)
        if index % 10 == 0:
            wall = time.perf_counter() - t_start
            print(f"[{index}/{len(jobs)}] ok={done} skip={skipped} fail={failed} wall={wall:.0f}s", file=sys.stderr, flush=True)

    wall = time.perf_counter() - t_start
    print(
        json.dumps(
            {
                "stage": "summary",
                "done": done,
                "skipped": skipped,
                "failed": failed,
                "audio_seconds": round(total_audio, 1),
                "wall_seconds": round(wall, 1),
                "realtime_factor": round(wall / total_audio, 2) if total_audio else None,
            },
            ensure_ascii=False,
        ),
        flush=True,
    )
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
