import { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Eraser,
  Globe,
  Loader2,
  Lock,
  Mic2,
  Play,
  Radio,
  Volume2,
  X,
} from 'lucide-react';
import { DIRECTION_TAGS, SAMPLE_SCRIPTS } from '../constants/directionTags';
import { formatBytes } from '../services/api';
import type { ApiErrorPayload, PublicConfig, VoiceItem } from '../types/voxai';

interface StudioEditorProps {
  text: string;
  onChangeText: (value: string) => void;
  quickVoices: VoiceItem[];
  selectedVoice: VoiceItem;
  onSelectVoice: (voice: VoiceItem) => void;
  speed: number;
  onChangeSpeed: (speed: number) => void;
  bitrate: 64 | 128 | 192;
  onChangeBitrate: (bitrate: 64 | 128 | 192) => void;
  mode: 'standard' | 'stream';
  onChangeMode: (mode: 'standard' | 'stream') => void;
  saveToHistory: boolean;
  onChangeSaveToHistory: (save: boolean) => void;
  config: PublicConfig | null;
  backendOnline: boolean;
  apiKeyConfigured: boolean;
  isGenerating: boolean;
  streamBytes: number;
  error: ApiErrorPayload | null;
  onDismissError: () => void;
  onGenerate: () => void;
  onTestVoice: (voice: VoiceItem) => void;
  testingVoiceId: string | null;
  onOpenVoiceLibrary: () => void;
}

const SPEED_PRESETS = [0.8, 1.0, 1.2, 1.5];

export function StudioEditor({
  text,
  onChangeText,
  quickVoices,
  selectedVoice,
  onSelectVoice,
  speed,
  onChangeSpeed,
  bitrate,
  onChangeBitrate,
  mode,
  onChangeMode,
  saveToHistory,
  onChangeSaveToHistory,
  config,
  backendOnline,
  apiKeyConfigured,
  isGenerating,
  streamBytes,
  error,
  onDismissError,
  onGenerate,
  onTestVoice,
  testingVoiceId,
  onOpenVoiceLibrary,
}: StudioEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const maxChars = config?.maxTextLength ?? 5000;
  const detectedTags = text.match(/\[[a-zA-Z0-9_\-\s]+\]/g) ?? [];
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  // Garante que a voz ativa selecionada na biblioteca apareça no seletor rápido do estúdio
  const dropdownVoices = quickVoices.some((v) => v.voice_id === selectedVoice.voice_id)
    ? quickVoices
    : [selectedVoice, ...quickVoices];

  const handleInsertTag = (tag: string) => {
    const el = textareaRef.current;
    if (!el) {
      const prefix = text.length > 0 && !text.endsWith(' ') ? ' ' : '';
      onChangeText(`${text}${prefix}${tag} `);
      return;
    }

    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needsTrailingSpace = after.length === 0 || !/^\s/.test(after);
    const insertion = `${needsLeadingSpace ? ' ' : ''}${tag}${needsTrailingSpace ? ' ' : ''}`;
    const nextValue = `${before}${insertion}${after}`;

    onChangeText(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursor = before.length + insertion.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleCopyVoiceId = async () => {
    try {
      await navigator.clipboard.writeText(selectedVoice.voice_id);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // ignora erro de clipboard
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
      {/* Coluna principal: Editor de texto e tags de direção */}
      <section className="bg-[#12151D] border border-[#222836] rounded-xl flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#202634]">
          <div className="flex items-center gap-3 min-w-0">
            <label htmlFor="studio-voice-select" className="text-xs font-medium text-[#8B97AE] shrink-0">
              Voz
            </label>
            <select
              id="studio-voice-select"
              value={selectedVoice.voice_id}
              onChange={(e) => {
                const chosen = dropdownVoices.find((v) => v.voice_id === e.target.value);
                if (chosen) {
                  setAvatarFailed(false);
                  onSelectVoice(chosen);
                }
              }}
              className="bg-[#181C27] border border-[#2A3142] rounded-lg px-3 py-1.5 text-sm font-medium text-[#F1F4F9] focus:outline-none focus:border-[#4F7CFF] max-w-[280px]"
            >
              {dropdownVoices.map((voice) => (
                <option key={voice.voice_id} value={voice.voice_id}>
                  {voice.name} — {voice.language}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onOpenVoiceLibrary}
              className="text-xs font-medium text-[#7AA0FF] hover:text-[#A5C0FF] transition-colors whitespace-nowrap"
            >
              Explorar biblioteca
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#8B97AE] font-mono tabular-nums">
            <span>{wordCount} palavras</span>
            <span aria-hidden="true">·</span>
            <span className={text.length > maxChars ? 'text-[#F87171]' : ''}>
              {text.length} / {maxChars}
            </span>
            {detectedTags.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#8EB0FF]">{detectedTags.length} tags</span>
              </>
            )}
          </div>
        </div>

        {/* Barra de inserção de tags de emoção e direção */}
        <div className="px-6 py-3.5 border-b border-[#1D2230] bg-[#10131B] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#A4B0C6]">
              Direção de voz e emoções — clique para inserir na posição do cursor
            </span>
            <div className="flex items-center gap-3">
              {SAMPLE_SCRIPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => onChangeText(sample.text)}
                  className="text-xs text-[#8FA0BE] hover:text-white transition-colors whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {DIRECTION_TAGS.map((item) => (
              <button
                key={item.tag}
                type="button"
                title={`${item.description} Exemplo: ${item.example}`}
                onClick={() => handleInsertTag(item.tag)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#181D29] border border-[#283042] text-xs text-[#DCE3F0] hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap"
              >
                <span className="font-mono text-[#7AA0FF]">{item.tag}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Área de texto */}
        <div className="p-6">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => onChangeText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isGenerating && text.trim()) {
                e.preventDefault();
                onGenerate();
              }
            }}
            rows={11}
            maxLength={maxChars + 200}
            placeholder="Digite seu roteiro aqui. Você pode usar tags de direção diretamente no texto, como [excited] Estou muito feliz! [break] [whispering] Não conte esse segredo."
            className="w-full resize-y min-h-[240px] bg-transparent text-[15px] leading-7 text-[#F4F6FA] placeholder:text-[#5B667D] focus:outline-none"
          />

          <p className="mt-3 text-xs text-[#738099]">
            As tags entre colchetes são preservadas integralmente na requisição enviada ao modelo Fish Audio S3 Pro Free. Atalho: Ctrl + Enter.
          </p>
        </div>

        {/* Alerta de erro */}
        {error && (
          <div
            role="alert"
            className="mx-6 mb-5 rounded-lg border border-[#EF4444]/35 bg-[#241318] p-4 flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <AlertCircle className="h-4 w-4 text-[#F87171] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-semibold text-[#FECACA]">
                  Falha na geração de áudio ({error.code})
                </div>
                <p className="text-xs leading-relaxed text-[#FCA5A5]">{error.error}</p>
                {error.details && (
                  <p className="text-xs font-mono text-[#FDA4AF]/80 break-words">
                    {error.details}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dispensar erro"
              className="text-[#FCA5A5] hover:text-white transition-colors shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!backendOnline && !error && (
          <div className="mx-6 mb-5 rounded-lg border border-[#EF4444]/35 bg-[#241318] px-4 py-3 flex items-start gap-3">
            <AlertCircle className="h-4 w-4 text-[#F87171] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-[#FCA5A5]">
              <span className="font-semibold">Backend indisponível no momento.</span>{' '}
              O servidor não respondeu em <code className="font-mono text-white">/api/health</code>. Verifique se a função backend está publicada e ativa.
            </div>
          </div>
        )}

        {backendOnline && !apiKeyConfigured && !error && (
          <div className="mx-6 mb-5 rounded-lg border border-[#F59E0B]/30 bg-[#1F1A10] px-4 py-3 flex items-start gap-3">
            <AlertCircle className="h-4 w-4 text-[#FBBF24] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-[#FDE68A]">
              <span className="font-semibold">Síntese aguardando credencial no servidor.</span>{' '}
              A biblioteca pública de vozes já está operacional; configure a variável de ambiente da Fish Audio no servidor (ex.: Environment Variables da Vercel) para sintetizar arquivos MP3 reais.
            </div>
          </div>
        )}

        {/* Rodapé de ação do editor */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-t border-[#202634] bg-[#10131B] rounded-b-xl">
          <div className="flex items-center gap-3">
            <div
              role="group"
              aria-label="Modo de síntese"
              className="inline-flex items-center p-1 rounded-lg bg-[#171B26] border border-[#242B3B]"
            >
              <button
                type="button"
                onClick={() => onChangeMode('standard')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'standard'
                    ? 'bg-[#252D40] text-white'
                    : 'text-[#8B97AE] hover:text-[#DCE3F0]'
                }`}
              >
                Padrão MP3
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('stream')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'stream'
                    ? 'bg-[#252D40] text-white'
                    : 'text-[#8B97AE] hover:text-[#DCE3F0]'
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                <span>Streaming</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onChangeText('')}
              disabled={!text || isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#8B97AE] hover:text-white hover:bg-[#1A202E] transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Limpar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating || !text.trim() || text.length > maxChars}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-sm font-semibold text-white transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>
                  {mode === 'stream' && streamBytes > 0
                    ? `Recebendo (${formatBytes(streamBytes)})`
                    : 'Gerando áudio...'}
                </span>
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4" />
                <span>Gerar Áudio</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Coluna lateral: Voz ativa, controles de síntese e identificação do modelo */}
      <aside className="space-y-5">
        <div className="bg-[#12151D] border border-[#222836] rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {selectedVoice.avatar && !avatarFailed ? (
                <img
                  src={selectedVoice.avatar}
                  alt={selectedVoice.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-10 w-10 rounded-lg object-cover border border-[#2A3142] shrink-0"
                />
              ) : (
                <div className="h-10 w-10 rounded-lg bg-[#1A2030] border border-[#283042] flex items-center justify-center text-[#7AA0FF] shrink-0">
                  <Mic2 className="h-4 w-4" />
                </div>
              )}

              <div className="min-w-0">
                <div className="text-xs text-[#7C88A0]">Voz selecionada</div>
                <h2 className="mt-0.5 text-base font-semibold text-[#F4F6FA] truncate">
                  {selectedVoice.name}
                </h2>
                <div className="text-xs text-[#8B97AE] truncate">
                  {selectedVoice.language}
                  {selectedVoice.author ? ` · ${selectedVoice.author.name}` : ''}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onTestVoice(selectedVoice)}
              disabled={testingVoiceId !== null || isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A2030] border border-[#2A3245] text-xs font-medium text-[#E2E8F5] hover:border-[#4F7CFF] transition-colors disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {testingVoiceId === selectedVoice.voice_id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>Testar</span>
            </button>
          </div>

          {selectedVoice.description && (
            <p className="text-xs leading-relaxed text-[#94A0B8] line-clamp-3">
              {selectedVoice.description}
            </p>
          )}

          <div className="pt-3 border-t border-[#1E2432] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-[#738099]">voice_id</div>
              <div className="font-mono text-xs text-[#CBD5E8] truncate">
                {selectedVoice.voice_id}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyVoiceId}
              aria-label="Copiar voice_id"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-[#94A0B8] hover:text-white hover:bg-[#1A2030] transition-colors shrink-0"
            >
              {copiedRef ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Parâmetros de síntese */}
        <div className="bg-[#12151D] border border-[#222836] rounded-xl p-5 space-y-5">
          <h3 className="text-sm font-semibold text-[#F1F4F9]">Parâmetros de síntese</h3>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="speed-slider" className="text-[#A4B0C6]">
                Velocidade da fala
              </label>
              <span className="font-mono tabular-nums text-[#F1F4F9] font-medium">
                {speed.toFixed(2)}x
              </span>
            </div>
            <input
              id="speed-slider"
              type="range"
              min={config?.speedRange.min ?? 0.5}
              max={config?.speedRange.max ?? 2.0}
              step={config?.speedRange.step ?? 0.05}
              value={speed}
              onChange={(e) => onChangeSpeed(Number(e.target.value))}
              className="w-full studio-slider"
            />
            <div className="flex items-center justify-between gap-1.5">
              {SPEED_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeSpeed(preset)}
                  className={`flex-1 py-1 rounded-md text-xs font-mono tabular-nums transition-colors ${
                    Math.abs(speed - preset) < 0.01
                      ? 'bg-[#1E2638] text-white border border-[#3B5998]'
                      : 'bg-[#171B26] text-[#8B97AE] border border-transparent hover:text-white'
                  }`}
                >
                  {preset.toFixed(1)}x
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs text-[#A4B0C6]">Qualidade MP3</div>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#171B26] border border-[#242B3B]">
              {([64, 128, 192] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onChangeBitrate(rate)}
                  className={`py-1.5 rounded-md text-xs font-mono tabular-nums transition-colors ${
                    bitrate === rate
                      ? 'bg-[#252D40] text-white font-medium'
                      : 'text-[#8B97AE] hover:text-white'
                  }`}
                >
                  {rate} kbps
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#1E2432] flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#DCE3F0]">Salvar no histórico</div>
              <div className="text-[11px] text-[#738099]">
                Mantém o MP3 disponível após reinicializações
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={saveToHistory}
              onClick={() => onChangeSaveToHistory(!saveToHistory)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                saveToHistory ? 'bg-[#4F7CFF]' : 'bg-[#252B3B]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                  saveToHistory ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Identificação do modelo obrigatório */}
        <div className="bg-[#12151D] border border-[#222836] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#7C88A0]">Mecanismo de síntese</span>
            <Lock className="h-3.5 w-3.5 text-[#7C88A0]" />
          </div>
          <div className="text-sm font-semibold text-[#F4F6FA]">
            Fish Audio — S3 Pro Free
          </div>
          <div className="flex items-center gap-2 text-xs text-[#94A0B8]">
            <Globe className="h-3.5 w-3.5 shrink-0 text-[#4F7CFF]" />
            <span>API externa oficial · modelo travado em s3-pro-free</span>
          </div>
          <p className="text-xs leading-relaxed text-[#7C88A0]">
            O identificador <code className="font-mono text-[#B7C3D9]">s3-pro-free</code> é aplicado exclusivamente no backend. Nenhum modelo pago é acionado como fallback.
          </p>
        </div>
      </aside>
    </div>
  );
}
