import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Download,
  FileText,
  Loader2,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import { formatBytes, formatDateTimeBr, triggerFileDownload } from '../services/api';
import type { HistoryEntry } from '../types/voxai';

interface HistoryViewProps {
  items: HistoryEntry[];
  loading: boolean;
  activeTrackId: string | null;
  onPlayEntry: (entry: HistoryEntry) => void;
  onReuseInStudio: (entry: HistoryEntry) => void;
  onDeleteEntry: (id: string) => Promise<void>;
  onGoToStudio: () => void;
}

export function HistoryView({
  items,
  loading,
  activeTrackId,
  onPlayEntry,
  onReuseInStudio,
  onDeleteEntry,
  onGoToStudio,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [voiceFilter, setVoiceFilter] = useState('Todas');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const voiceNames = useMemo(() => {
    const names = Array.from(new Set(items.map((item) => item.voiceName)));
    return ['Todas', ...names];
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchVoice = voiceFilter === 'Todas' || item.voiceName === voiceFilter;
      const matchText =
        !q ||
        item.text.toLowerCase().includes(q) ||
        item.voiceName.toLowerCase().includes(q) ||
        item.referenceId.toLowerCase().includes(q);
      return matchVoice && matchText;
    });
  }, [items, search, voiceFilter]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteEntry(id);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((row) => (
          <div
            key={row}
            className="h-24 rounded-xl bg-[#12151D] border border-[#222836] p-5 flex items-center justify-between"
          >
            <div className="space-y-2.5 w-2/3">
              <div className="h-4 w-3/4 rounded bg-[#1C2130]" />
              <div className="h-3 w-1/2 rounded bg-[#181C28]" />
            </div>
            <div className="h-8 w-28 rounded-lg bg-[#1C2130]" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="bg-[#12151D] border border-[#222836] rounded-xl px-6 py-14 text-center space-y-3">
        <h2 className="text-base font-semibold text-[#F4F6FA]">
          Nenhum áudio gerado no histórico
        </h2>
        <p className="text-xs text-[#8B97AE] max-w-md mx-auto leading-relaxed">
          Todos os arquivos MP3 sintetizados com a opção de salvamento ativa aparecem aqui e permanecem disponíveis após reinicializações.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={onGoToStudio}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-xs font-semibold text-white transition-colors"
          >
            <span>Ir para o Estúdio</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="h-4 w-4 text-[#6F7C94] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por texto ou voz..."
            className="w-full rounded-lg bg-[#12151D] border border-[#222836] pl-10 pr-4 py-2 text-sm text-[#F4F6FA] placeholder:text-[#636F87] focus:outline-none focus:border-[#4F7CFF]"
          />
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="history-voice-filter" className="text-xs text-[#8B97AE]">
            Voz
          </label>
          <select
            id="history-voice-filter"
            value={voiceFilter}
            onChange={(e) => setVoiceFilter(e.target.value)}
            className="bg-[#12151D] border border-[#222836] rounded-lg px-3 py-2 text-xs text-[#F1F4F9] focus:outline-none focus:border-[#4F7CFF]"
          >
            {voiceNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-[#12151D] border border-[#222836] rounded-xl divide-y divide-[#1E2432]">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#8B97AE]">
            Nenhum registro corresponde aos critérios de busca.
          </div>
        ) : (
          filtered.map((entry) => {
            const isPlayingTarget = activeTrackId === entry.id;
            return (
              <div
                key={entry.id}
                className={`p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                  isPlayingTarget ? 'bg-[#161C29]' : 'hover:bg-[#151923]'
                }`}
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <p className="text-sm text-[#F1F4F9] leading-relaxed line-clamp-2 break-words">
                    {entry.text}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#8B97AE] font-mono tabular-nums">
                    <span className="font-sans font-medium text-[#C8D1E2]">{entry.voiceName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTimeBr(entry.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.speed.toFixed(2)}x</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {entry.provider === 'freetts' || entry.provider === 'speechify'
                        ? (entry.format || 'mp3').toUpperCase()
                        : `${entry.bitrate} kbps`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(entry.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {entry.provider === 'freetts'
                        ? 'FreeTTS API'
                        : entry.provider === 'speechify'
                          ? `Speechify (${entry.mode === 'stream' ? 'Stream' : 'Padrão'})`
                          : entry.mode === 'stream'
                            ? 'Streaming'
                            : 'Padrão'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#8EB0FF]">{entry.model}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPlayEntry(entry)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-xs font-medium text-white transition-colors whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Reproduzir</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const ext =
                        entry.format === 'wav'
                          ? 'wav'
                          : entry.format === 'ogg'
                            ? 'ogg'
                            : entry.format === 'aac'
                              ? 'aac'
                              : 'mp3';
                      triggerFileDownload(
                        `${entry.audioUrl}?download=1`,
                        `voxai-${entry.voiceName.toLowerCase().replace(/\s+/g, '-')}-${entry.id}.${ext}`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181D29] border border-[#283042] text-xs font-medium text-[#DCE3F0] hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      Baixar {(entry.format || 'mp3').replace('mp3-hd', 'mp3').toUpperCase()}
                    </span>
                  </button>

                  {entry.srtUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          entry.srtUrl!,
                          `voxai-${entry.voiceName.toLowerCase().replace(/\s+/g, '-')}-${entry.id}.srt`
                        )
                      }
                      title="Baixar legenda sincronizada SRT"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181D29] border border-[#283042] text-xs font-medium text-[#DCE3F0] hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>SRT</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onReuseInStudio(entry)}
                    title="Abrir este texto e voz novamente no editor"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium text-[#94A0B8] hover:text-white hover:bg-[#1B2130] transition-colors whitespace-nowrap"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    <span>Editar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    disabled={deletingId === entry.id}
                    aria-label="Excluir registro do histórico"
                    className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-[#8B97AE] hover:text-[#FCA5A5] hover:bg-[#241318] transition-colors disabled:opacity-45"
                  >
                    {deletingId === entry.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
