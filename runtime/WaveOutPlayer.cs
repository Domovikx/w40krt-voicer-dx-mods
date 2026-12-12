using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace W40KRTAudioDirectMod
{
    /// <summary>
    /// Проигрывание PCM (из декодированного Opus) напрямую через winmm waveOut —
    /// без временного WAV и без Unity-аудио.
    ///
    /// Почему так: у игры Unity-аудио выключено (`AudioSettings.outputSampleRate == 0`,
    /// `AudioClip.Create` отдаёт 0 сэмплов), поэтому AudioSource не играет. MCI играет,
    /// но только файл — приходилось писать WAV на диск. waveOut принимает буферы в
    /// памяти: декод → буферы → устройство, диск не трогаем.
    ///
    /// Буферы: весь PCM режется на куски по 100 мс, все куски ставятся в очередь
    /// устройства сразу (драйвер сам их проигрывает по порядку). Старт — после
    /// первого куска (~10–20 мс), конец — когда последний кусок помечен WHDR_DONE.
    /// </summary>
    public static class WaveOutPlayer
    {
        private const int WAVE_MAPPER = -1;
        private const int WHDR_DONE = 0x00000001;
        private const int WHDR_PREPARED = 0x00000002;
        private const int CALLBACK_NULL = 0x00000000;
        private const int CHUNK_SAMPLES = 4800; // 100 мс при 48 кГц

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        private struct WAVEFORMATEX
        {
            public ushort wFormatTag;
            public ushort nChannels;
            public uint nSamplesPerSec;
            public uint nAvgBytesPerSec;
            public ushort nBlockAlign;
            public ushort wBitsPerSample;
            public ushort cbSize;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WAVEHDR
        {
            public IntPtr lpData;
            public uint dwBufferLength;
            public uint dwBytesRecorded;
            public IntPtr dwUser;
            public uint dwFlags;
            public uint dwLoops;
            public IntPtr lpNext;
            public IntPtr reserved;
        }

        [DllImport("winmm.dll")] private static extern int waveOutOpen(out IntPtr hwo, int uDeviceID, ref WAVEFORMATEX pwfx, IntPtr dwCallback, IntPtr dwInstance, int fdwOpen);
        [DllImport("winmm.dll")] private static extern int waveOutPrepareHeader(IntPtr hwo, IntPtr pwh, int cbwh);
        [DllImport("winmm.dll")] private static extern int waveOutUnprepareHeader(IntPtr hwo, IntPtr pwh, int cbwh);
        [DllImport("winmm.dll")] private static extern int waveOutWrite(IntPtr hwo, IntPtr pwh, int cbwh);
        [DllImport("winmm.dll")] private static extern int waveOutReset(IntPtr hwo);
        [DllImport("winmm.dll")] private static extern int waveOutClose(IntPtr hwo);

        private static IntPtr _device = IntPtr.Zero;
        private static readonly List<IntPtr> _headers = new List<IntPtr>();
        private static IntPtr _pcmBuffer = IntPtr.Zero;
        private static IntPtr _lastHeader = IntPtr.Zero;
        private static int _lastHeaderFlags;
        private static int _headerSize = Marshal.SizeOf(typeof(WAVEHDR));

        public static string LastError = "";
        public static int LastChunks;

        public static bool IsPlaying
        {
            get
            {
                if (_device == IntPtr.Zero || _lastHeader == IntPtr.Zero) return false;
                var hdr = (WAVEHDR)Marshal.PtrToStructure(_lastHeader, typeof(WAVEHDR));
                return (hdr.dwFlags & WHDR_DONE) == 0;
            }
        }

        /// <summary>
        /// Проиграть PCM (float −1..1, моно 48 кГц). Возвращает false, если устройство
        /// не открылось — тогда вызывающий может уйти на MCI-fallback.
        /// </summary>
        public static bool Play(float[] pcm, float volume)
        {
            Stop();
            LastError = "";
            if (pcm == null || pcm.Length == 0) { LastError = "пустой PCM"; return false; }

            var fmt = new WAVEFORMATEX
            {
                wFormatTag = 1,               // PCM
                nChannels = 1,
                nSamplesPerSec = 48000,
                wBitsPerSample = 16,
                nBlockAlign = 2,
                nAvgBytesPerSec = 48000 * 2,
                cbSize = 0,
            };

            int r = waveOutOpen(out _device, WAVE_MAPPER, ref fmt, IntPtr.Zero, IntPtr.Zero, CALLBACK_NULL);
            if (r != 0)
            {
                _device = IntPtr.Zero;
                LastError = "waveOutOpen=" + r;
                return false;
            }

            int totalBytes = pcm.Length * 2;
            _pcmBuffer = Marshal.AllocHGlobal(totalBytes);
            // Громкость применяем к сэмплам: у waveOut нет громкости на поток.
            float gain = volume < 0f ? 0f : (volume > 1f ? 1f : volume);
            var shorts = new short[pcm.Length];
            for (int i = 0; i < pcm.Length; i++)
            {
                float v = pcm[i] * gain;
                if (v > 1f) v = 1f; else if (v < -1f) v = -1f;
                shorts[i] = (short)(v * 32767f);
            }
            Marshal.Copy(shorts, 0, _pcmBuffer, shorts.Length);

            _headers.Clear();
            _lastHeader = IntPtr.Zero;
            int offset = 0;
            while (offset < totalBytes)
            {
                int bytes = Math.Min(CHUNK_SAMPLES * 2, totalBytes - offset);
                IntPtr hdrPtr = Marshal.AllocHGlobal(_headerSize);
                var hdr = new WAVEHDR
                {
                    lpData = new IntPtr(_pcmBuffer.ToInt64() + offset),
                    dwBufferLength = (uint)bytes,
                    dwFlags = 0,
                };
                Marshal.StructureToPtr(hdr, hdrPtr, false);
                if (waveOutPrepareHeader(_device, hdrPtr, _headerSize) != 0)
                {
                    LastError = "waveOutPrepareHeader";
                    Marshal.FreeHGlobal(hdrPtr);
                    break;
                }
                if (waveOutWrite(_device, hdrPtr, _headerSize) != 0)
                {
                    LastError = "waveOutWrite";
                    Marshal.FreeHGlobal(hdrPtr);
                    break;
                }
                _headers.Add(hdrPtr);
                _lastHeader = hdrPtr;
                offset += bytes;
            }
            LastChunks = _headers.Count;
            if (_headers.Count == 0) { Stop(); return false; }
            return true;
        }

        public static void Stop()
        {
            if (_device != IntPtr.Zero)
            {
                try { waveOutReset(_device); } catch { }
                foreach (var hdr in _headers)
                {
                    try { waveOutUnprepareHeader(_device, hdr, _headerSize); } catch { }
                    Marshal.FreeHGlobal(hdr);
                }
                _headers.Clear();
                try { waveOutClose(_device); } catch { }
                _device = IntPtr.Zero;
            }
            if (_pcmBuffer != IntPtr.Zero)
            {
                Marshal.FreeHGlobal(_pcmBuffer);
                _pcmBuffer = IntPtr.Zero;
            }
            _lastHeader = IntPtr.Zero;
            _lastHeaderFlags = 0;
        }
    }
}
