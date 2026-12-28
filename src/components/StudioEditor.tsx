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
import type {
  ApiErrorPayload,
  FreeTtsOutputFormat,
  PublicConfig,
  SpeechifyAudioFormat,
  SpeechifyModel,
  TtsProvider,
  VoiceItem,
} from '../types/voxai';

interface StudioEditorProps {
  provider: TtsProvider;
  onChangeProvider: (provider: TtsProvider) => void;
  text: string;
  onChangeText: (value: string) => void;
  quickVoices: VoiceItem[];
  selectedVoice: VoiceItem;
  onSelectVoice: (voice: VoiceItem) => void;
  speed: number;
  onChangeSpeed: (speed: number) => void;
  pitch: number;
  onChangePitch: (pitch: number) => void;
  outputFormat: FreeTtsOutputFormat;
  onChangeOutputFormat: (format: FreeTtsOutputFormat) => void;
  speechifyModel: SpeechifyModel;
  onChangeSpeechifyModel: (model: SpeechifyModel) => void;
  speechifyFormat: SpeechifyAudioFormat;
  onChangeSpeechifyFormat: (format: SpeechifyAudioFormat) => void;
  speechifyLanguage: string;
  onChangeSpeechifyLanguage: (lang: string) => void;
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
  onOpenVoiceLibrary: (provider?: TtsProvider) => void;
}

const SPEED_PRESETS = [0.8, 1.0, 1.2, 1.5];
const PITCH_PRESETS = [-10, 0, 5, 10];
const FREETTS_FORMATS: { value: FreeTtsOutputFormat; label: string }[] = [
  { value: 'mp3', label: 'MP3' },
  { value: 'mp3-hd', label: 'MP3 HD' },
  { value: 'wav', label: 'WAV' },
  { value: 'ogg', label: 'OGG' },
];
const SPEECHIFY_MODELS: { value: SpeechifyModel; label: string; note: string }[] = [
  { value: 'simba-3.5', label: 'Simba 3.5', note: '48 idiomas' },
  { value: 'simba-3.2', label: 'Simba 3.2', note: 'Inglês' },
  { value: 'simba-3.0', label: 'Simba 3.0', note: '6 idiomas' },
];
const SPEECHIFY_FORMATS: { value: SpeechifyAudioFormat; label: string }[] = [
  { value: 'mp3', label: 'MP3' },
  { value: 'wav', label: 'WAV' },
  { value: 'ogg', label: 'OGG' },
  { value: 'aac', label: 'AAC' },
];
const SPEECHIFY_LANGUAGES: { value: string; label: string }[] = [
  { value: '', label: 'Automático (idioma da voz)' },
  { value: 'pt-BR', label: 'Português (Brasil — pt-BR)' },
  { value: 'pt-PT', label: 'Português (Portugal — pt-PT)' },
  { value: 'en-US', label: 'Inglês (EUA — en-US)' },
  { value: 'en-GB', label: 'Inglês (Reino Unido — en-GB)' },
  { value: 'es-ES', label: 'Espanhol (Espanha — es-ES)' },
  { value: 'es-MX', label: 'Espanhol (México — es-MX)' },
  { value: 'fr-FR', label: 'Francês (fr-FR)' },
  { value: 'de-DE', label: 'Alemão (de-DE)' },
  { value: 'it-IT', label: 'Italiano (it-IT)' },
  { value: 'ja-JP', label: 'Japonês (ja-JP)' },
  { value: 'ko-KR', label: 'Coreano (ko-KR)' },
  { value: 'zh-CN', label: 'Chinês (zh-CN)' },
  { value: 'ru-RU', label: 'Russo (ru-RU)' },
  { value: 'ar-AE', label: 'Árabe (ar-AE)' },
  { value: 'hi-IN', label: 'Hindi (hi-IN)' },
];
const SPEECHIFY_SSML_SNIPPETS: { tag: string; label: string }[] = [
  { tag: '<break time="500ms" />', label: 'Pausa 0.5s' },
  { tag: '<break time="1s" />', label: 'Pausa 1s' },
  { tag: '<prosody rate="slow">trecho lento</prosody>', label: 'Ritmo lento' },
  { tag: '<prosody rate="fast">trecho rápido</prosody>', label: 'Ritmo rápido' },
];

export function StudioEditor({
  provider,
  onChangeProvider,
  text,
  onChangeText,
  quickVoices,
  selectedVoice,
  onSelectVoice,
  speed,
  onChangeSpeed,
  pitch,
  onChangePitch,
  outputFormat,
  onChangeOutputFormat,
  speechifyModel,
  onChangeSpeechifyModel,
  speechifyFormat,
  onChangeSpeechifyFormat,
  speechifyLanguage,
  onChangeSpeechifyLanguage,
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

  const isFreeTts = provider === 'freetts';
  const isSpeechify = provider === 'speechify';
  const isFishAudio = provider === 'fish_audio';
  const maxChars = isSpeechify ? 20000 : (config?.maxTextLength ?? 5000);
  const detectedTags = isFishAudio ? (text.match(/\[[a-zA-Z0-9_\-\s]+\]/g) ?? []) : [];
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const ratePct = Math.round((speed - 1.0) * 100);
  const rateLabel = ratePct >= 0 ? `+${ratePct}%` : `${ratePct}%`;
  const pitchLabel = pitch >= 0 ? `+${pitch}Hz` : `${pitch}Hz`;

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
        {/* Seletor de provedor de API */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-b border-[#202634] bg-[#0F1219] rounded-t-xl">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-[#8B97AE] whitespace-nowrap">Provedor API</span>
            <div
              role="tablist"
              aria-label="Selecionar provedor de síntese"
              className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#171B26] border border-[#242B3B]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={isFishAudio}
                onClick={() => onChangeProvider('fish_audio')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  isFishAudio
                    ? 'bg-[#252D40] text-white'
                    : 'text-[#8B97AE] hover:text-[#DCE3F0]'
                }`}
              >
                Fish Audio (S3 Pro Free)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isFreeTts}
                onClick={() => onChangeProvider('freetts')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  isFreeTts
                    ? 'bg-[#252D40] text-white'
                    : 'text-[#8B97AE] hover:text-[#DCE3F0]'
                }`}
              >
                FreeTTS API (2.489+)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isSpeechify}
                onClick={() => onChangeProvider('speechify')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  isSpeechify
                    ? 'bg-[#252D40] text-white'
                    : 'text-[#8B97AE] hover:text-[#DCE3F0]'
                }`}
              >
                Speechify (Simba 3.5)
              </button>
            </div>
          </div>

          <span className="text-[11px] text-[#7C88A0]">
            {isFreeTts
              ? 'MP3/WAV/OGG + legendas SRT · 10 req/min grátis'
              : isSpeechify
                ? `${speechifyModel} · 48 idiomas · SSML e streaming real`
                : 'Streaming real MP3 · tags de emoção'}
          </span>
        </div>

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
              onClick={() => onOpenVoiceLibrary(provider)}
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

        {/* Barra de inserção de tags (Fish Audio), SSML (Speechify) ou roteiros rápidos (FreeTTS) */}
        <div className="px-6 py-3.5 border-b border-[#1D2230] bg-[#10131B] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#A4B0C6]">
              {isFreeTts
                ? 'Roteiros de teste rápido — FreeTTS gera áudio neural e legendas SRT sincronizadas'
                : isSpeechify
                  ? 'Suporte a texto simples ou SSML (<speak>...</speak>) — clique para inserir pausas ou ritmo'
                  : 'Direção de voz e emoções — clique para inserir na posição do cursor'}
            </span>
            <div className="flex items-center gap-3">
              {SAMPLE_SCRIPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() =>
                    onChangeText(
                      isFishAudio ? sample.text : sample.text.replace(/\[[^\]]+\]\s*/g, '')
                    )
                  }
                  className="text-xs text-[#8FA0BE] hover:text-white transition-colors whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {isFishAudio && (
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
          )}

          {isSpeechify && (
            <div className="flex flex-wrap items-center gap-2">
              {SPEECHIFY_SSML_SNIPPETS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    if (!/^<speak[\s>]/i.test(text.trim())) {
                      onChangeText(`<speak>${text.trim()} ${item.tag}</speak>`);
                    } else {
                      handleInsertTag(item.tag);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#181D29] border border-[#283042] text-xs text-[#DCE3F0] hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap"
                >
                  <span className="font-mono text-[#7AA0FF]">{item.label}</span>
                </button>
              ))}
            </div>
          )}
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
            placeholder={
              isFreeTts
                ? 'Digite seu texto aqui para sintetizar com uma das 2.489+ vozes neurais da FreeTTS API (ex.: pt-BR-FranciscaNeural, en-US-JennyNeural)...'
                : isSpeechify
                  ? 'Digite texto simples ou SSML (<speak>Olá! <break time="500ms" /> Bem-vindo ao VoxAI Studio.</speak>) para sintetizar com Speechify Simba 3.5...'
                  : 'Digite seu roteiro aqui. Você pode usar tags de direção diretamente no texto, como [excited] Estou muito feliz! [break] [whispering] Não conte esse segredo.'
            }
            className="w-full resize-y min-h-[240px] bg-transparent text-[15px] leading-7 text-[#F4F6FA] placeholder:text-[#5B667D] focus:outline-none"
          />

          <p className="mt-3 text-xs text-[#738099]">
            {isFreeTts
              ? 'A FreeTTS API gera automaticamente o áudio e o arquivo de legendas SRT sincronizadas (disponível por 1 hora). Atalho: Ctrl + Enter.'
              : isSpeechify
                ? 'Speechify Simba 3.5 fala 48 idiomas com qualquer voz ou clone (até 20.000 caracteres por geração). Atalho: Ctrl + Enter.'
                : 'As tags entre colchetes são preservadas integralmente na requisição enviada ao modelo Fish Audio S3 Pro Free. Atalho: Ctrl + Enter.'}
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
              <span className="font-semibold">
                {isFreeTts
                  ? 'FreeTTS API aguardando chave no servidor.'
                  : isSpeechify
                    ? 'Speechify API aguardando chave no servidor.'
                    : 'Síntese aguardando credencial no servidor.'}
              </span>{' '}
              {isFreeTts ? (
                <>
                  O catálogo de 2.489+ vozes já está operacional; configure a variável{' '}
                  <code className="font-mono text-white">FREETTS_API_KEY</code> no ambiente do servidor (ex.: Environment Variables da Vercel ou Secrets) com sua chave gratuita de{' '}
                  <span className="underline">freetts.org</span>.
                </>
              ) : isSpeechify ? (
                <>
                  As prévias oficiais Staff Picks já estão disponíveis na Biblioteca; configure a variável{' '}
                  <code className="font-mono text-white">SPEECHIFY_API_KEY</code> no ambiente do servidor (ex.: Environment Variables da Vercel ou Secrets) com sua chave de{' '}
                  <span className="underline">platform.speechify.ai</span> para sintetizar áudio e listar clones.
                </>
              ) : (
                <>
                  A biblioteca pública de vozes já está operacional; configure a variável{' '}
                  <code className="font-mono text-white">FISH_API_KEY</code> no ambiente do servidor (ex.: Environment Variables da Vercel) para sintetizar arquivos MP3 reais.
                </>
              )}
            </div>
          </div>
        )}

        {/* Rodapé de ação do editor */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-t border-[#202634] bg-[#10131B] rounded-b-xl">
          <div className="flex items-center gap-3">
            {!isFreeTts ? (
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
                  {isSpeechify ? `Padrão ${speechifyFormat.toUpperCase()}` : 'Padrão MP3'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('stream')}
                  disabled={isSpeechify && speechifyFormat === 'wav'}
                  title={
                    isSpeechify && speechifyFormat === 'wav'
                      ? 'Streaming Speechify suporta MP3, OGG e AAC'
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                    mode === 'stream' && !(isSpeechify && speechifyFormat === 'wav')
                      ? 'bg-[#252D40] text-white'
                      : 'text-[#8B97AE] hover:text-[#DCE3F0]'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  <span>Streaming</span>
                </button>
              </div>
            ) : (
              <span className="text-xs font-mono text-[#8B97AE] bg-[#171B26] border border-[#242B3B] rounded-lg px-3 py-2">
                {outputFormat.toUpperCase()} + SRT
              </span>
            )}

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
                {isFreeTts ? 'Taxa de fala (rate)' : 'Velocidade da fala'}
              </label>
              <span className="font-mono tabular-nums text-[#F1F4F9] font-medium">
                {isFreeTts ? `${rateLabel} (${speed.toFixed(2)}x)` : `${speed.toFixed(2)}x`}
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

          {isFreeTts ? (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="pitch-slider" className="text-[#A4B0C6]">
                    Tom da voz (pitch)
                  </label>
                  <span className="font-mono tabular-nums text-[#F1F4F9] font-medium">
                    {pitchLabel}
                  </span>
                </div>
                <input
                  id="pitch-slider"
                  type="range"
                  min={-20}
                  max={20}
                  step={1}
                  value={pitch}
                  onChange={(e) => onChangePitch(Number(e.target.value))}
                  className="w-full studio-slider"
                />
                <div className="flex items-center justify-between gap-1.5">
                  {PITCH_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onChangePitch(preset)}
                      className={`flex-1 py-1 rounded-md text-xs font-mono tabular-nums transition-colors ${
                        pitch === preset
                          ? 'bg-[#1E2638] text-white border border-[#3B5998]'
                          : 'bg-[#171B26] text-[#8B97AE] border border-transparent hover:text-white'
                      }`}
                    >
                      {preset >= 0 ? `+${preset}Hz` : `${preset}Hz`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs text-[#A4B0C6]">Formato de áudio</div>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#171B26] border border-[#242B3B]">
                  {FREETTS_FORMATS.map((fmt) => (
                    <button
                      key={fmt.value}
                      type="button"
                      onClick={() => onChangeOutputFormat(fmt.value)}
                      className={`py-1.5 rounded-md text-xs font-mono transition-colors ${
                        outputFormat === fmt.value
                          ? 'bg-[#252D40] text-white font-medium'
                          : 'text-[#8B97AE] hover:text-white'
                      }`}
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : isSpeechify ? (
            <>
              <div className="space-y-2">
                <div className="text-xs text-[#A4B0C6]">Modelo Simba</div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#171B26] border border-[#242B3B]">
                  {SPEECHIFY_MODELS.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => onChangeSpeechifyModel(m.value)}
                      className={`py-1.5 px-1 rounded-md text-xs transition-colors ${
                        speechifyModel === m.value
                          ? 'bg-[#252D40] text-white font-medium'
                          : 'text-[#8B97AE] hover:text-white'
                      }`}
                    >
                      <div>{m.label}</div>
                      <div className="text-[10px] text-[#7C88A0]">{m.note}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="speechify-language" className="block text-xs text-[#A4B0C6]">
                  Idioma da fala (<code className="font-mono text-[#9BB6F5]">language</code>)
                </label>
                <select
                  id="speechify-language"
                  value={speechifyLanguage}
                  onChange={(e) => onChangeSpeechifyLanguage(e.target.value)}
                  className="w-full rounded-lg bg-[#171B26] border border-[#242B3B] px-3 py-2 text-xs text-[#F1F4F9] focus:outline-none focus:border-[#4F7CFF]"
                >
                  {SPEECHIFY_LANGUAGES.map((lang) => (
                    <option key={lang.value || 'auto'} value={lang.value}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="text-xs text-[#A4B0C6]">Formato de áudio</div>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#171B26] border border-[#242B3B]">
                  {SPEECHIFY_FORMATS.map((fmt) => (
                    <button
                      key={fmt.value}
                      type="button"
                      onClick={() => onChangeSpeechifyFormat(fmt.value)}
                      className={`py-1.5 rounded-md text-xs font-mono transition-colors ${
                        speechifyFormat === fmt.value
                          ? 'bg-[#252D40] text-white font-medium'
                          : 'text-[#8B97AE] hover:text-white'
                      }`}
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>

              {speechifyFormat === 'mp3' && (
                <div className="space-y-2">
                  <div className="text-xs text-[#A4B0C6]">Qualidade MP3 (24 kHz)</div>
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
              )}
            </>
          ) : (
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
          )}

          <div className="pt-3 border-t border-[#1E2432] flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#DCE3F0]">Salvar no histórico</div>
              <div className="text-[11px] text-[#738099]">
                Mantém o áudio disponível após reinicializações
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

        {/* Identificação do mecanismo de síntese ativo */}
        <div className="bg-[#12151D] border border-[#222836] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#7C88A0]">Mecanismo de síntese</span>
            <Lock className="h-3.5 w-3.5 text-[#7C88A0]" />
          </div>
          {isFreeTts ? (
            <>
              <div className="text-sm font-semibold text-[#F4F6FA]">
                FreeTTS API — Vozes Neurais
              </div>
              <div className="flex items-center gap-2 text-xs text-[#94A0B8]">
                <Globe className="h-3.5 w-3.5 shrink-0 text-[#4F7CFF]" />
                <span>freetts.org · 2.489+ vozes · áudio + SRT</span>
              </div>
              <p className="text-xs leading-relaxed text-[#7C88A0]">
                Nível gratuito: até 10 requisições/min e 5.000 caracteres por geração. Autenticação via <code className="font-mono text-[#B7C3D9]">x-api-key</code> protegida exclusivamente no backend.
              </p>
            </>
          ) : isSpeechify ? (
            <>
              <div className="text-sm font-semibold text-[#F4F6FA]">
                Speechify API — {speechifyModel}
              </div>
              <div className="flex items-center gap-2 text-xs text-[#94A0B8]">
                <Globe className="h-3.5 w-3.5 shrink-0 text-[#4F7CFF]" />
                <span>api.speechify.ai/v1 · 48 idiomas · SSML</span>
              </div>
              <p className="text-xs leading-relaxed text-[#7C88A0]">
                Integração HTTP oficial com cabeçalho <code className="font-mono text-[#B7C3D9]">Speechify-Version: 2026-09-30</code>, streaming real e credencial protegida exclusivamente no servidor.
              </p>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
