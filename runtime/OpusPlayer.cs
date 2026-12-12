using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using Concentus.Structs;
using UnityEngine;

namespace W40KRTAudioDirectMod
{
    /// <summary>
    /// Плеер Opus для мода: декод в <c>float[]</c> прямо через Span-API Concentus,
    /// кэш декодированных клипов, воспроизведение через <see cref="AudioSource"/>.
    ///
    /// Зачем вместо <c>mciSendString</c>: MCI не умеет Opus, а WAV в паке — это
    /// 48,5 ГБ против 1,5 ГБ. Декод одной реплики 7–12 с занимает 15–20 мс на
    /// десктопе (замер 2026-12-08), мусор gen0 собирается за ~1,4 мс.
    ///
    /// Схема: реплика → кэш? играем. Нет? фоновый декод → (main thread) AudioClip.
    /// Пока декодится, звук не играется — задержка ~20–40 мс, для реплики это норма.
    /// </summary>
    public static class OpusPlayer
    {
        private const int SampleRate = 48000;
        private const int FrameSize = 960;              // 20 мс кадр Opus при 48 кГц
        private const long CacheBudgetBytes = 32L << 20; // 32 МБ под декодированные клипы

        private sealed class Entry
        {
            public AudioClip clip;
            public long bytes;
            public long used;
        }

        private static readonly OpusDecoder Decoder = new OpusDecoder(SampleRate, 1);
        private static readonly object DecodeLock = new object();
        private static readonly object CacheLock = new object();
        private static readonly Dictionary<string, Entry> Cache = new Dictionary<string, Entry>();
        private static readonly Queue<Action> MainThreadQueue = new Queue<Action>();

        private static long _cacheBytes;
        private static long _clock;
        private static AudioSource _source;
        private static int _pending;

        /// <summary>Создаётся один раз из мода (после загрузки UMM).</summary>
        public static void Init(GameObject host)
        {
            if (_source != null) return;
            _source = host.AddComponent<AudioSource>();
            _source.playOnAwake = false;
            _source.spatialBlend = 0f; // 2D: реплика не должна панорамироваться
            _source.volume = 1f;
        }

        /// <summary>Вызывать каждый кадр из мода (OnUpdate), это разгружает очередь фоновых декодов.</summary>
        public static void Update()
        {
            while (true)
            {
                Action action;
                lock (MainThreadQueue)
                {
                    if (MainThreadQueue.Count == 0) break;
                    action = MainThreadQueue.Dequeue();
                }
                try { action(); }
                catch (Exception e) { Debug.LogWarning("[OpusPlayer] " + e.Message); }
            }
        }

        /// <summary>Диагностика для e2e: сколько клипов декодировано и последняя ошибка.</summary>
        public static int DecodedCount;
        public static int LastPcmSamples;
        public static string LastPlayInfo = "";
        public static string LastError = "";

        public static bool IsPlaying
        {
            get { return _source != null && _source.isPlaying; }
        }

        public static float PlaybackSeconds
        {
            get { return _source != null && _source.clip != null ? _source.clip.length : 0f; }
        }

        /// <summary>
        /// Воспроизведение через Unity AudioSource. В Rogue Trader НЕ РАБОТАЕТ:
        /// Unity-аудио у игры выключено (`AudioSettings.outputSampleRate == 0`,
        /// `AudioClip.Create` отдаёт 0 сэмплов) — проверено 2026-12-11.
        /// Рабочий путь: `TryDecodeToWav` + `mciSendString` (см. `Main.PlayClip`).
        /// Оставлено как запасной, если игра когда-нибудь включит Unity-аудио.
        /// </summary>
        /// <summary>
        /// Декодировать opus в WAV (PCM16 mono 48 кГц) для проигрывания через MCI.
        ///
        /// Зачем не AudioSource: у игры выключено Unity-аудио
        /// (`AudioSettings.outputSampleRate == 0`, `AudioClip.Create` даёт 0 сэмплов),
        /// поэтому играем через `mciSendString`, как мод и делал для WAV.
        /// </summary>
        /// <summary>Декодировать opus в PCM (float, моно 48 кГц) для waveOut.</summary>
        public static float[] DecodeToPcm(string opusPath, out string error)
        {
            error = "";
            try
            {
                var pcm = Decode(File.ReadAllBytes(opusPath));
                if (pcm.Length == 0) { error = "декодер вернул 0 сэмплов"; return null; }
                LastPcmSamples = pcm.Length;
                DecodedCount++;
                return pcm;
            }
            catch (Exception e)
            {
                error = e.GetType().Name + ": " + e.Message;
                LastError = error;
                return null;
            }
        }

        public static bool TryDecodeToWav(string opusPath, string wavPath, out string error)
        {
            error = "";
            try
            {
                float[] pcm = Decode(File.ReadAllBytes(opusPath));
                if (pcm.Length == 0) { error = "декодер вернул 0 сэмплов"; return false; }
                using (var fs = new FileStream(wavPath, FileMode.Create, FileAccess.Write))
                using (var bw = new BinaryWriter(fs))
                {
                    int dataBytes = pcm.Length * 2;
                    bw.Write(new[] { (byte)'R', (byte)'I', (byte)'F', (byte)'F' });
                    bw.Write(36 + dataBytes);
                    bw.Write(new[] { (byte)'W', (byte)'A', (byte)'V', (byte)'E' });
                    bw.Write(new[] { (byte)'f', (byte)'m', (byte)'t', (byte)' ' });
                    bw.Write(16);
                    bw.Write((short)1);           // PCM
                    bw.Write((short)1);           // mono
                    bw.Write(SampleRate);
                    bw.Write(SampleRate * 2);     // byte rate
                    bw.Write((short)2);           // block align
                    bw.Write((short)16);          // bits
                    bw.Write(new[] { (byte)'d', (byte)'a', (byte)'t', (byte)'a' });
                    bw.Write(dataBytes);
                    for (int i = 0; i < pcm.Length; i++)
                    {
                        float v = pcm[i];
                        if (v > 1f) v = 1f; else if (v < -1f) v = -1f;
                        bw.Write((short)(v * 32767f));
                    }
                }
                LastPcmSamples = pcm.Length;
                DecodedCount++;
                return true;
            }
            catch (Exception e)
            {
                error = e.GetType().Name + ": " + e.Message;
                LastError = error;
                return false;
            }
        }

        public static void Play(string path, float volume = 1f)
        {
            if (_source == null || string.IsNullOrEmpty(path)) return;

            lock (CacheLock)
            {
                Entry cached;
                if (Cache.TryGetValue(path, out cached))
                {
                    var entry = cached;
                    entry.used = ++_clock;
                    PlayClip(entry.clip, volume);
                    return;
                }
            }

            if (Interlocked.Increment(ref _pending) > 4) { Interlocked.Decrement(ref _pending); return; }

            Task.Run(new Action(() =>
            {
                AudioClip clip = null;
                try
                {
                    var pcm = Decode(File.ReadAllBytes(path));
                    LastPcmSamples = pcm.Length;
                    Enqueue(() =>
                    {
                        try
                        {
                            DecodedCount++;
                            LastError = "";
                            clip = AudioClip.Create(Path.GetFileNameWithoutExtension(path), pcm.Length, 1, SampleRate, false);
                            LastPlayInfo = "created=" + (clip != null) + " samples=" + (clip == null ? -1 : clip.samples)
                                + " outRate=" + AudioSettings.outputSampleRate;
                            clip.SetData(pcm, 0);
                            Store(path, clip);
                            PlayClip(clip, volume);
                        }
                        catch (Exception e)
                        {
                            LastError = e.GetType().Name + ": " + e.Message;
                        }
                        finally { Interlocked.Decrement(ref _pending); }
                    });
                }
                catch (Exception e)
                {
                    Interlocked.Decrement(ref _pending);
                    LastError = e.Message;
                    Debug.LogWarning("[OpusPlayer] decode " + Path.GetFileName(path) + ": " + e.Message);
                }
                GC.KeepAlive(clip);
            }));
        }

        public static void Stop()
        {
            if (_source != null) _source.Stop();
        }

        /// <summary>Сбросить кэш (например, при смене языка).</summary>
        public static void ClearCache()
        {
            lock (CacheLock)
            {
                foreach (var e in Cache.Values) UnityEngine.Object.Destroy(e.clip);
                Cache.Clear();
                _cacheBytes = 0;
            }
        }

        private static void PlayClip(AudioClip clip, float volume)
        {
            LastPlayInfo = LastPlayInfo + " | play: samples=" + (clip == null ? -1 : clip.samples)
                + " srcNull=" + (_source == null)
                + " vol=" + volume.ToString("0.00");
            _source.Stop();
            _source.clip = clip;
            _source.volume = Mathf.Clamp01(volume);
            _source.Play();
        }

        private static void Store(string path, AudioClip clip)
        {
            long bytes = (long)clip.samples * 4; // float[] внутри клипа
            lock (CacheLock)
            {
                if (Cache.ContainsKey(path)) return;
                Cache[path] = new Entry { clip = clip, bytes = bytes, used = ++_clock };
                _cacheBytes += bytes;
                while (_cacheBytes > CacheBudgetBytes && Cache.Count > 1)
                {
                    string oldestKey = null;
                    long oldest = long.MaxValue;
                    foreach (var kv in Cache)
                    {
                        if (kv.Value.used >= oldest) continue;
                        oldest = kv.Value.used;
                        oldestKey = kv.Key;
                    }
                    if (oldestKey == null) break;
                    _cacheBytes -= Cache[oldestKey].bytes;
                    UnityEngine.Object.Destroy(Cache[oldestKey].clip);
                    Cache.Remove(oldestKey);
                }
            }
        }

        private static void Enqueue(Action action)
        {
            lock (MainThreadQueue) MainThreadQueue.Enqueue(action);
        }

        /// <summary>
        /// Ogg Opus → float[]. Пакеты разбираем сами: Concentus.Oggfile отдаёт новый
        /// <c>short[]</c> на каждый пакет (≈17 МБ мусора на реплику), а Span-декод
        /// пишет сразу в целевой буфер.
        /// </summary>
        private static float[] Decode(byte[] bytes)
        {
            // Длительность оцениваем по битрейту 24 кбит/с; точное значение приходит
            // из mappings.json, но и оценка с запасом 10 % не даёт перевыделений.
            var pcm = new float[Math.Max(FrameSize, (int)(bytes.Length * 8.0 / 24000.0 * SampleRate * 1.1))];
            int written = 0;
            int pos = 0;
            var packet = new byte[1500];
            int packetLen = 0;
            int headerPackets = 0;
            int preSkip = 0;
            long lastGranule = 0;

            while (pos + 27 <= bytes.Length)
            {
                if (bytes[pos] != (byte)'O' || bytes[pos + 1] != (byte)'g' || bytes[pos + 2] != (byte)'g' || bytes[pos + 3] != (byte)'S')
                {
                    pos++;
                    continue;
                }
                int segments = bytes[pos + 26];
                int tableStart = pos + 27;
                int cursor = tableStart + segments;
                // granule position страницы: точное число сэмплов до её конца.
                lastGranule = BitConverter.ToInt64(bytes, pos + 6);
                if (headerPackets == 0 && cursor + 12 <= bytes.Length)
                {
                    // OpusHead: 8 байт магии + версия + каналы, дальше pre-skip (LE16).
                    preSkip = bytes[cursor + 10] | (bytes[cursor + 11] << 8);
                }
                for (int s = 0; s < segments; s++)
                {
                    int len = bytes[tableStart + s];
                    if (packetLen + len > packet.Length) break;
                    Buffer.BlockCopy(bytes, cursor, packet, packetLen, len);
                    packetLen += len;
                    cursor += len;
                    if (len == 255) continue;

                    // конец пакета
                    if (headerPackets < 2)
                    {
                        headerPackets++; // OpusHead и OpusTags — не звук
                    }
                    else
                    {
                        if (written + FrameSize > pcm.Length) Array.Resize(ref pcm, pcm.Length * 2 + FrameSize);
                        int got;
                        lock (DecodeLock) got = Decoder.Decode(packet, 0, packetLen, pcm, written, FrameSize, false);
                        written += got;
                    }
                    packetLen = 0;
                }
                int pageLen = 0;
                for (int s = 0; s < segments; s++) pageLen += bytes[tableStart + s];
                pos = tableStart + segments + pageLen;
            }

            // Обрезаем хвост по granule (в потоке бывает «лишний» кадр) и
            // выбрасываем pre-skip — ровно так же, как это делает ffmpeg.
            long expected = lastGranule - preSkip;
            if (expected > 0 && expected < written) written = (int)expected;
            if (preSkip > 0 && preSkip < written)
            {
                Array.Copy(pcm, preSkip, pcm, 0, written - preSkip);
                written -= preSkip;
            }
            if (written != pcm.Length) Array.Resize(ref pcm, written);
            return pcm;
        }
    }
}
