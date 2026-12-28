import { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatBytes, triggerFileDownload, triggerMp3Download } from '../services/api';
import type { ActiveAudioTrack } from '../types/voxai';

interface AudioPlayerBarProps {
  track: ActiveAudioTrack | null;
  autoPlaySignal: number;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5];

export function AudioPlayerBar({ track, autoPlaySignal }: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const trackUrl = track?.url ?? null;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !trackUrl) {
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    setPlaybackError(null);
    setCurrentTime(0);
    setDuration(0);
    audio.src = trackUrl;
    audio.playbackRate = playbackRate;
    audio.volume = muted ? 0 : volume;
    audio.load();

    if (autoPlaySignal > 0) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          // Navegador pode bloquear autoplay sem interação direta; usuário pode clicar em Reproduzir
          setIsPlaying(false);
        });
    }
  }, [trackUrl, autoPlaySignal]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    setPlaybackError(null);

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setPlaybackError('Não foi possível reproduzir este arquivo MP3 no navegador.');
        setIsPlaying(false);
      }
    }
  };

  const handleRestart = () => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    audio.currentTime = 0;
    setCurrentTime(0);
  };

  const handleSeek = (value: number) => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    audio.currentTime = value;
    setCurrentTime(value);
  };

  const handleDownload = () => {
    if (!track) return;
    if (track.isStreaming && !track.downloadUrl) return;
    const downloadUrl =
      track.downloadUrl ?? (track.isObjectUrl ? track.url : `${track.url}?download=1`);
    const slug = track.voiceName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const ext =
      track.format === 'wav'
        ? 'wav'
        : track.format === 'ogg'
          ? 'ogg'
          : track.format === 'aac'
            ? 'aac'
            : 'mp3';
    triggerMp3Download(downloadUrl, `voxai-${slug}-${track.model}.${ext}`);
  };

  const handleDownloadSrt = () => {
    if (!track?.srtUrl) return;
    const slug = track.voiceName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerFileDownload(track.srtUrl, `voxai-${slug}.srt`);
  };

  const downloadFormatLabel =
    track?.format === 'wav'
      ? 'WAV'
      : track?.format === 'ogg'
        ? 'OGG'
        : track?.format === 'aac'
          ? 'AAC'
          : 'MP3';

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;

  return (
    <footer className="border-t border-[#202634] bg-[#10131A] px-4 sm:px-6 py-3">
      <audio
        ref={audioRef}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          setDuration(Number.isFinite(d) ? d : 0);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        onError={() => {
          setIsPlaying(false);
          setPlaybackError('Erro ao carregar o áudio MP3 no player.');
        }}
      />

      {!track ? (
        <div className="flex items-center justify-between gap-4 py-1 text-xs text-[#738099]">
          <span>Nenhum áudio carregado no player. Gere uma narração ou selecione um item do histórico.</span>
          <span className="hidden sm:inline font-mono">MP3 · Fish Audio s3-pro-free</span>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-5">
          {/* Controles de transporte */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pausar áudio' : 'Reproduzir áudio'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-white transition-colors shrink-0"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={handleRestart}
              aria-label="Reiniciar reprodução"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A0B8] hover:text-white hover:bg-[#191E2A] transition-colors shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <div className="min-w-0 max-w-[200px] sm:max-w-[240px] ml-1">
              <div className="text-xs font-semibold text-[#F1F4F9] truncate">{track.title}</div>
              <div className="text-[11px] text-[#8B97AE] truncate font-mono tabular-nums">
                {track.voiceName} · {formatBytes(track.sizeBytes)} · {track.model}
              </div>
            </div>
          </div>

          {/* Barra de progresso e tempo */}
          <div className="flex-1 flex items-center gap-3 min-w-0">
            <span className="font-mono text-xs tabular-nums text-[#94A0B8] shrink-0">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Progresso da reprodução"
              min={0}
              max={safeDuration > 0 ? safeDuration : 1}
              step={0.05}
              value={safeDuration > 0 ? Math.min(currentTime, safeDuration) : 0}
              disabled={safeDuration === 0}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="w-full studio-slider"
            />
            <span className="font-mono text-xs tabular-nums text-[#7C88A0] shrink-0">
              {track.isStreaming && safeDuration === 0 ? 'Ao vivo' : formatTime(safeDuration)}
            </span>
          </div>

          {/* Velocidade do player, volume e download MP3 */}
          <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
            <div className="flex items-center gap-1">
              {PLAYBACK_RATES.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                    playbackRate === rate
                      ? 'bg-[#22293A] text-white'
                      : 'text-[#7C88A0] hover:text-white'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>

            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Ativar som' : 'Silenciar'}
                className="text-[#94A0B8] hover:text-white transition-colors"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  setMuted(false);
                  setVolume(Number(e.target.value));
                }}
                className="w-16 studio-slider"
              />
            </div>

            {track.srtUrl && (
              <button
                type="button"
                onClick={handleDownloadSrt}
                title="Baixar legendas sincronizadas (SRT)"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171B26] border border-[#2B3347] text-xs font-medium text-[#CBD5E8] hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>SRT</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownload}
              disabled={Boolean(track.isStreaming && !track.downloadUrl)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A2030] border border-[#2B3347] text-xs font-medium text-[#F1F4F9] hover:border-[#4F7CFF] transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {track.isStreaming && !track.downloadUrl
                  ? 'Finalizando...'
                  : `Baixar ${downloadFormatLabel}`}
              </span>
            </button>
          </div>
        </div>
      )}

      {playbackError && (
        <div className="mt-2 text-xs text-[#FCA5A5]">{playbackError}</div>
      )}
    </footer>
  );
}
