import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  Play,
  Send,
} from 'lucide-react';
import { formatBytes, triggerMp3Download } from '../../services/api';
import type { SpeechifyAudioFormat, SpeechifyModel, TtsProvider } from '../../types/voxai';
import { copyToClipboard } from './copyUtils';

type PlaygroundEndpoint =
  | 'GET /api/models'
  | 'GET /api/voices'
  | 'GET /api/voices/languages'
  | 'POST /api/synthesize'
  | 'POST /api/synthesize/stream'
  | 'GET /api/freetts/srt/{fileId}'
  | 'GET /api/history'
  | 'GET /api/health'
  | 'GET /api/config';

const ENDPOINTS: { id: PlaygroundEndpoint; method: 'GET' | 'POST'; path: string; summary: string }[] = [
  {
    id: 'GET /api/models',
    method: 'GET',
    path: '/api/models',
    summary: 'Listar provedores e modelos selecionáveis',
  },
  {
    id: 'GET /api/voices',
    method: 'GET',
    path: '/api/voices',
    summary: 'Pesquisar vozes por provedor, modelo e filtros',
  },
  {
    id: 'GET /api/voices/languages',
    method: 'GET',
    path: '/api/voices/languages',
    summary: 'Listar idiomas disponíveis por provedor',
  },
  {
    id: 'POST /api/synthesize',
    method: 'POST',
    path: '/api/synthesize',
    summary: 'Gerar áudio escolhendo provedor, modelo e formato',
  },
  {
    id: 'POST /api/synthesize/stream',
    method: 'POST',
    path: '/api/synthesize/stream',
    summary: 'Gerar áudio em streaming progressivo',
  },
  {
    id: 'GET /api/freetts/srt/{fileId}',
    method: 'GET',
    path: '/api/freetts/srt/:fileId',
    summary: 'Baixar legendas SRT sincronizadas (FreeTTS)',
  },
  {
    id: 'GET /api/history',
    method: 'GET',
    path: '/api/history',
    summary: 'Listar áudios salvos no histórico',
  },
  {
    id: 'GET /api/health',
    method: 'GET',
    path: '/api/health',
    summary: 'Verificar saúde do backend e provedores',
  },
  {
    id: 'GET /api/config',
    method: 'GET',
    path: '/api/config',
    summary: 'Consultar configurações públicas',
  },
];

const DEFAULT_VOICE_BY_PROVIDER: Record<TtsProvider, string> = {
  fish_audio: '933563129e564b19a115bedd57b7406a',
  freetts: 'pt-BR-FranciscaNeural',
  speechify: 'fabio-agent',
};

interface PlaygroundResponse {
  status: number;
  statusText: string;
  durationMs: number;
  contentType: string;
  url: string;
  providerHeader: string | null;
  modelHeader: string | null;
  srtUrlHeader: string | null;
  jsonText: string | null;
  audioUrl: string | null;
  audioBytes: number;
  audioExt: string;
}

function extensionFromContentType(ct: string): string {
  const lower = ct.toLowerCase();
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('aac')) return 'aac';
  return 'mp3';
}

export function ApiPlayground() {
  const [endpoint, setEndpoint] = useState<PlaygroundEndpoint>('GET /api/models');

  // Filtro de provedor para GET /api/models, GET /api/voices, GET /api/voices/languages
  const [queryProvider, setQueryProvider] = useState<'' | TtsProvider>('');
  const [voiceProvider, setVoiceProvider] = useState<TtsProvider>('speechify');
  const [voiceModel, setVoiceModel] = useState<'' | SpeechifyModel>('simba-3.5');
  const [freeOnly, setFreeOnly] = useState(false);

  // Parâmetros de GET /api/voices
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('pt');
  const [gender, setGender] = useState('');
  const [age, setAge] = useState('');
  const [style, setStyle] = useState('');
  const [tags, setTags] = useState('');
  const [hasSample, setHasSample] = useState(false);
  const [sortBy, setSortBy] = useState('task_count');
  const [page, setPage] = useState('1');
  const [pageSize, setPageSize] = useState('5');

  // Parâmetros de POST /api/synthesize e /api/synthesize/stream
  const [synthProvider, setSynthProvider] = useState<TtsProvider>('speechify');
  const [speechifyModel, setSpeechifyModel] = useState<SpeechifyModel>('simba-3.5');
  const [speechifyFormat, setSpeechifyFormat] = useState<SpeechifyAudioFormat>('mp3');
  const [speechifyLanguage, setSpeechifyLanguage] = useState('pt-BR');
  const [freettsFormat, setFreettsFormat] = useState<'mp3' | 'mp3-hd' | 'wav' | 'ogg'>('mp3');
  const [freettsRate, setFreettsRate] = useState('+0%');
  const [freettsPitch, setFreettsPitch] = useState('+0Hz');
  const [mp3Bitrate, setMp3Bitrate] = useState<'64' | '128' | '192'>('128');
  const [synthText, setSynthText] = useState(
    'Olá! Esta é uma demonstração interativa da API do VoxAI Studio.'
  );
  const [voiceId, setVoiceId] = useState(DEFAULT_VOICE_BY_PROVIDER.speechify);
  const [speed, setSpeed] = useState('1.0');

  // Parâmetro de GET /api/freetts/srt/{fileId}
  const [srtFileId, setSrtFileId] = useState('');

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PlaygroundResponse | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [copiedAction, setCopiedAction] = useState<'url' | 'curl' | null>(null);

  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  const handleSynthProviderChange = (nextProvider: TtsProvider) => {
    setSynthProvider(nextProvider);
    setVoiceId(DEFAULT_VOICE_BY_PROVIDER[nextProvider]);
  };

  const buildSynthPayload = (): Record<string, unknown> => {
    if (synthProvider === 'speechify') {
      return {
        provider: 'speechify',
        speechify_model: speechifyModel,
        text: synthText,
        voice_id: voiceId.trim() || DEFAULT_VOICE_BY_PROVIDER.speechify,
        ...(speechifyLanguage.trim() ? { language: speechifyLanguage.trim() } : {}),
        audio_format: speechifyFormat,
        ...(speechifyFormat === 'mp3' ? { mp3_bitrate: Number(mp3Bitrate) } : {}),
        speed: Number(speed) || 1.0,
        saveToHistory: false,
      };
    }
    if (synthProvider === 'freetts') {
      return {
        provider: 'freetts',
        text: synthText,
        voice_id: voiceId.trim() || DEFAULT_VOICE_BY_PROVIDER.freetts,
        output_format: freettsFormat,
        rate: freettsRate.trim() || '+0%',
        pitch: freettsPitch.trim() || '+0Hz',
        saveToHistory: false,
      };
    }
    return {
      provider: 'fish_audio',
      text: synthText,
      voice_id: voiceId.trim() || DEFAULT_VOICE_BY_PROVIDER.fish_audio,
      speed: Number(speed) || 1.0,
      mp3_bitrate: Number(mp3Bitrate),
      saveToHistory: false,
    };
  };

  const buildRequestUrl = (): string => {
    if (endpoint === 'GET /api/models') {
      return queryProvider ? `/api/models?provider=${encodeURIComponent(queryProvider)}` : '/api/models';
    }
    if (endpoint === 'GET /api/voices') {
      const qs = new URLSearchParams();
      qs.set('provider', voiceProvider);
      if (voiceProvider === 'speechify' && voiceModel) qs.set('model', voiceModel);
      if (voiceProvider === 'freetts' && freeOnly) qs.set('free_only', 'true');
      if (search.trim()) qs.set('search', search.trim());
      if (language.trim()) qs.set('language', language.trim());
      if (gender.trim()) qs.set('gender', gender.trim());
      if (age.trim()) qs.set('age', age.trim());
      if (style.trim()) qs.set('style', style.trim());
      if (tags.trim()) qs.set('tags', tags.trim());
      if (hasSample) qs.set('has_sample', 'true');
      if (sortBy.trim()) qs.set('sort_by', sortBy.trim());
      if (page.trim()) qs.set('page', page.trim());
      if (pageSize.trim()) qs.set('page_size', pageSize.trim());
      return `/api/voices?${qs.toString()}`;
    }
    if (endpoint === 'GET /api/voices/languages') {
      return `/api/voices/languages?provider=${encodeURIComponent(voiceProvider)}`;
    }
    if (endpoint === 'POST /api/synthesize') return '/api/synthesize';
    if (endpoint === 'POST /api/synthesize/stream') return '/api/synthesize/stream';
    if (endpoint === 'GET /api/freetts/srt/{fileId}') {
      const id = srtFileId.trim() || '00000000-0000-0000-0000-000000000000';
      return `/api/freetts/srt/${encodeURIComponent(id)}`;
    }
    if (endpoint === 'GET /api/history') return '/api/history';
    if (endpoint === 'GET /api/health') return '/api/health';
    return '/api/config';
  };

  const isPostEndpoint =
    endpoint === 'POST /api/synthesize' || endpoint === 'POST /api/synthesize/stream';

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }

    const url = buildRequestUrl();
    const started = performance.now();

    try {
      const response = await fetch(url, {
        method: isPostEndpoint ? 'POST' : 'GET',
        headers: isPostEndpoint ? { 'Content-Type': 'application/json' } : undefined,
        body: isPostEndpoint ? JSON.stringify(buildSynthPayload()) : undefined,
      });

      const durationMs = Math.round(performance.now() - started);
      const contentType = response.headers.get('content-type') || 'desconhecido';
      const providerHeader = response.headers.get('x-voxai-provider');
      const modelHeader = response.headers.get('x-voxai-model');
      const srtUrlHeader = response.headers.get('x-voxai-srt-url');

      if (contentType.toLowerCase().includes('audio/')) {
        const buffer = await response.arrayBuffer();
        const ext = extensionFromContentType(contentType);
        const blob = new Blob([buffer], { type: contentType.split(';')[0] || 'audio/mpeg' });
        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;

        setResult({
          status: response.status,
          statusText: response.statusText,
          durationMs,
          contentType,
          url,
          providerHeader,
          modelHeader,
          srtUrlHeader,
          jsonText: null,
          audioUrl: objectUrl,
          audioBytes: blob.size,
          audioExt: ext,
        });
      } else {
        const rawText = await response.text();
        let formatted = rawText;
        try {
          formatted = JSON.stringify(JSON.parse(rawText), null, 2);
        } catch {
          // mantém texto bruto (ex.: legendas SRT)
        }
        setResult({
          status: response.status,
          statusText: response.statusText,
          durationMs,
          contentType,
          url,
          providerHeader,
          modelHeader,
          srtUrlHeader,
          jsonText: formatted,
          audioUrl: null,
          audioBytes: 0,
          audioExt: 'mp3',
        });
      }
    } catch {
      setResult({
        status: 0,
        statusText: 'Erro de rede',
        durationMs: Math.round(performance.now() - started),
        contentType: 'text/plain',
        url,
        providerHeader: null,
        modelHeader: null,
        srtUrlHeader: null,
        jsonText: JSON.stringify(
          { error: 'Não foi possível conectar ao servidor da API.' },
          null,
          2
        ),
        audioUrl: null,
        audioBytes: 0,
        audioExt: 'mp3',
      });
    } finally {
      setRunning(false);
    }
  };

  const handleCopyJson = async () => {
    if (!result?.jsonText) return;
    if (await copyToClipboard(result.jsonText)) {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1600);
    }
  };

  const handleCopyPlayground = async (kind: 'url' | 'curl') => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const fullUrl = `${origin}${buildRequestUrl()}`;
    const text =
      kind === 'url'
        ? fullUrl
        : isPostEndpoint
          ? `curl -X POST "${fullUrl}" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(buildSynthPayload(), null, 2)}' \\\n  --output voxai-audio.${synthProvider === 'speechify' ? speechifyFormat : synthProvider === 'freetts' ? (freettsFormat === 'mp3-hd' ? 'mp3' : freettsFormat) : 'mp3'}`
          : `curl "${fullUrl}"`;

    if (await copyToClipboard(text)) {
      setCopiedAction(kind);
      setTimeout(() => setCopiedAction((prev) => (prev === kind ? null : prev)), 1600);
    }
  };

  const statusTone =
    result && result.status >= 200 && result.status < 300
      ? 'text-[#4ADE80]'
      : result && result.status >= 400
        ? 'text-[#F87171]'
        : 'text-[#FCD34D]';

  return (
    <div className="bg-[#12151D] border border-[#222836] rounded-xl p-6 space-y-5">
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-[#F4F6FA]">10. Experimentar API</h3>
        <p className="text-xs text-[#8B97AE]">
          Teste todas as rotas ao vivo, escolha o provedor e o modelo desejado, inspecione o JSON retornado e reproduza ou baixe o áudio gerado.
        </p>
      </div>

      {/* Seletor de endpoint */}
      <div className="flex flex-wrap gap-2">
        {ENDPOINTS.map((item) => {
          const active = endpoint === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setEndpoint(item.id);
                setResult(null);
              }}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-mono transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#1D2538] border-[#4F7CFF] text-white'
                  : 'bg-[#161A24] border-[#242B3B] text-[#94A0B8] hover:text-white'
              }`}
            >
              <span
                className={
                  item.method === 'POST' ? 'text-[#FCD34D] font-semibold' : 'text-[#4ADE80] font-semibold'
                }
              >
                {item.method}
              </span>
              <span>{item.path}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleRun} className="space-y-4">
        {endpoint === 'GET /api/models' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">provider (opcional)</label>
              <select
                value={queryProvider}
                onChange={(e) => setQueryProvider(e.target.value as '' | TtsProvider)}
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              >
                <option value="">Todos os provedores</option>
                <option value="fish_audio">fish_audio (S3 Pro Free)</option>
                <option value="freetts">freetts (FreeTTS API)</option>
                <option value="speechify">speechify (Simba 3.5 / 3.2 / 3.0)</option>
              </select>
            </div>
          </div>
        )}

        {endpoint === 'GET /api/voices/languages' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">provider</label>
              <select
                value={voiceProvider}
                onChange={(e) => setVoiceProvider(e.target.value as TtsProvider)}
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              >
                <option value="speechify">speechify (Simba)</option>
                <option value="freetts">freetts (FreeTTS API)</option>
                <option value="fish_audio">fish_audio (Fish Audio)</option>
              </select>
            </div>
          </div>
        )}

        {endpoint === 'GET /api/voices' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">provider</label>
              <select
                value={voiceProvider}
                onChange={(e) => setVoiceProvider(e.target.value as TtsProvider)}
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              >
                <option value="speechify">speechify (Simba)</option>
                <option value="fish_audio">fish_audio (Fish Audio)</option>
                <option value="freetts">freetts (FreeTTS API)</option>
              </select>
            </div>
            {voiceProvider === 'speechify' && (
              <div className="space-y-1">
                <label className="text-xs text-[#8B97AE]">model (Simba)</label>
                <select
                  value={voiceModel}
                  onChange={(e) => setVoiceModel(e.target.value as '' | SpeechifyModel)}
                  className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                >
                  <option value="">(todos os modelos)</option>
                  <option value="simba-3.5">simba-3.5 (48 idiomas)</option>
                  <option value="simba-3.2">simba-3.2 (inglês)</option>
                  <option value="simba-3.0">simba-3.0 (6 idiomas)</option>
                </select>
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">search</label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ex.: Fábio, Francisca, narração"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">language</label>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                placeholder="Ex.: pt, en, es"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">gender (sexo)</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              >
                <option value="">(nenhum)</option>
                <option value="female">female (feminino)</option>
                <option value="male">male (masculino)</option>
                <option value="neutral">neutral (neutro)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">age (faixa etária)</label>
              <select
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              >
                <option value="">(nenhuma)</option>
                <option value="young">young (jovem)</option>
                <option value="middle-aged">middle-aged (adulto)</option>
                <option value="old">old (maduro)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">style (estilo)</label>
              <input
                type="text"
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                placeholder="Ex.: narration, calm, gaming"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">tags</label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="Ex.: narration,calm"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">sort_by</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              >
                <option value="task_count">task_count</option>
                <option value="score">score</option>
                <option value="like_count">like_count</option>
                <option value="created_at">created_at</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs text-[#8B97AE]">page</label>
                <input
                  type="number"
                  min={1}
                  value={page}
                  onChange={(e) => setPage(e.target.value)}
                  className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#8B97AE]">page_size</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value)}
                  className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                />
              </div>
            </div>
            <div className="flex flex-col justify-end gap-2 pb-1">
              <label className="flex items-center gap-2 text-xs text-[#CBD5E8]">
                <input
                  type="checkbox"
                  checked={hasSample}
                  onChange={(e) => setHasSample(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#4F7CFF]"
                />
                <span>has_sample=true</span>
              </label>
              {voiceProvider === 'freetts' && (
                <label className="flex items-center gap-2 text-xs text-[#CBD5E8]">
                  <input
                    type="checkbox"
                    checked={freeOnly}
                    onChange={(e) => setFreeOnly(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#4F7CFF]"
                  />
                  <span>free_only=true (plano gratuito)</span>
                </label>
              )}
            </div>
          </div>
        )}

        {isPostEndpoint && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#8B97AE]">provider</label>
                <select
                  value={synthProvider}
                  onChange={(e) => handleSynthProviderChange(e.target.value as TtsProvider)}
                  className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                >
                  <option value="speechify">speechify (Speechify Simba)</option>
                  <option value="fish_audio">fish_audio (Fish Audio s3-pro-free)</option>
                  <option value="freetts">freetts (FreeTTS API Neural)</option>
                </select>
              </div>

              {synthProvider === 'speechify' && (
                <>
                  <div className="space-y-1">
                    <label className="text-xs text-[#8B97AE]">speechify_model</label>
                    <select
                      value={speechifyModel}
                      onChange={(e) => setSpeechifyModel(e.target.value as SpeechifyModel)}
                      className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                    >
                      <option value="simba-3.5">simba-3.5 (48 idiomas)</option>
                      <option value="simba-3.2">simba-3.2 (inglês)</option>
                      <option value="simba-3.0">simba-3.0 (6 idiomas)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-[#8B97AE]">audio_format</label>
                    <select
                      value={speechifyFormat}
                      onChange={(e) => setSpeechifyFormat(e.target.value as SpeechifyAudioFormat)}
                      className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                    >
                      <option value="mp3">mp3</option>
                      <option value="wav">wav</option>
                      <option value="ogg">ogg</option>
                      <option value="aac">aac</option>
                    </select>
                  </div>
                </>
              )}

              {synthProvider === 'freetts' && (
                <>
                  <div className="space-y-1">
                    <label className="text-xs text-[#8B97AE]">output_format</label>
                    <select
                      value={freettsFormat}
                      onChange={(e) =>
                        setFreettsFormat(e.target.value as 'mp3' | 'mp3-hd' | 'wav' | 'ogg')
                      }
                      className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                    >
                      <option value="mp3">mp3</option>
                      <option value="mp3-hd">mp3-hd</option>
                      <option value="wav">wav</option>
                      <option value="ogg">ogg</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-xs text-[#8B97AE]">rate</label>
                      <input
                        type="text"
                        value={freettsRate}
                        onChange={(e) => setFreettsRate(e.target.value)}
                        placeholder="+0%"
                        className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-[#8B97AE]">pitch</label>
                      <input
                        type="text"
                        value={freettsPitch}
                        onChange={(e) => setFreettsPitch(e.target.value)}
                        placeholder="+0Hz"
                        className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                      />
                    </div>
                  </div>
                </>
              )}

              {synthProvider === 'fish_audio' && (
                <div className="space-y-1">
                  <label className="text-xs text-[#8B97AE]">mp3_bitrate</label>
                  <select
                    value={mp3Bitrate}
                    onChange={(e) => setMp3Bitrate(e.target.value as '64' | '128' | '192')}
                    className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                  >
                    <option value="64">64 kbps</option>
                    <option value="128">128 kbps</option>
                    <option value="192">192 kbps</option>
                  </select>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">text</label>
              <textarea
                rows={3}
                value={synthText}
                onChange={(e) => setSynthText(e.target.value)}
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3.5 py-2 text-xs text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-[#8B97AE]">voice_id</label>
                <input
                  type="text"
                  value={voiceId}
                  onChange={(e) => setVoiceId(e.target.value)}
                  placeholder="Identificador real da voz"
                  className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                />
              </div>
              {synthProvider === 'speechify' ? (
                <div className="space-y-1">
                  <label className="text-xs text-[#8B97AE]">language (opcional)</label>
                  <input
                    type="text"
                    value={speechifyLanguage}
                    onChange={(e) => setSpeechifyLanguage(e.target.value)}
                    placeholder="pt-BR, en-US..."
                    className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs text-[#8B97AE]">speed (0.5 – 2.0)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="2.0"
                    value={speed}
                    onChange={(e) => setSpeed(e.target.value)}
                    className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
                  />
                </div>
              )}
            </div>

            {/* Prévia do JSON que será enviado */}
            <details className="rounded-lg border border-[#1E2434] bg-[#0E1118] px-3.5 py-2 text-xs">
              <summary className="cursor-pointer text-[#8B97AE] hover:text-white select-none">
                Ver corpo JSON gerado para esta chamada
              </summary>
              <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-5 text-[#CBD5E8]">
                {JSON.stringify(buildSynthPayload(), null, 2)}
              </pre>
            </details>
          </div>
        )}

        {endpoint === 'GET /api/freetts/srt/{fileId}' && (
          <div className="space-y-1">
            <label className="text-xs text-[#8B97AE]">fileId (UUID retornado em X-VoxAI-File-Id)</label>
            <input
              type="text"
              value={srtFileId}
              onChange={(e) => setSrtFileId(e.target.value)}
              placeholder="Ex.: 550e8400-e29b-41d4-a716-446655440000"
              className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-xs font-mono text-[#F4F6FA] focus:outline-none focus:border-[#4F7CFF]"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1D2331]">
          <code className="text-xs font-mono text-[#94A0B8] break-all">
            {isPostEndpoint ? 'POST' : 'GET'} {buildRequestUrl()}
          </code>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyPlayground('url')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#161B27] border border-[#283042] hover:border-[#4F7CFF] text-xs font-medium text-[#CBD5E8] hover:text-white transition-colors whitespace-nowrap"
            >
              {copiedAction === 'url' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                  <span>URL copiada</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copiar URL</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleCopyPlayground('curl')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#161B27] border border-[#283042] hover:border-[#4F7CFF] text-xs font-medium text-[#CBD5E8] hover:text-white transition-colors whitespace-nowrap"
            >
              {copiedAction === 'curl' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                  <span>cURL copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copiar cURL</span>
                </>
              )}
            </button>
            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-xs font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {running ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Executando...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Executar requisição</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Resultado real */}
      {result && (
        <div className="rounded-xl border border-[#222836] bg-[#0D1017] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-[#1D2230] bg-[#111520] text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`font-semibold ${statusTone}`}>
                HTTP {result.status} {result.statusText}
              </span>
              <span aria-hidden="true" className="text-[#4B5568]">
                ·
              </span>
              <span className="text-[#94A0B8]">{result.durationMs} ms</span>
              <span aria-hidden="true" className="text-[#4B5568]">
                ·
              </span>
              <span className="text-[#7C88A0]">{result.contentType}</span>
              {result.providerHeader && (
                <>
                  <span aria-hidden="true" className="text-[#4B5568]">
                    ·
                  </span>
                  <span className="text-[#8EB0FF]">
                    {result.providerHeader}
                    {result.modelHeader ? ` / ${result.modelHeader}` : ''}
                  </span>
                </>
              )}
            </div>

            {result.jsonText && (
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs text-[#94A0B8] hover:text-white hover:bg-[#1C2232]"
              >
                {copiedJson ? (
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
            )}
          </div>

          {result.audioUrl ? (
            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#DCE3F0]">
                  <Play className="h-3.5 w-3.5 text-[#4F7CFF]" />
                  <span>
                    Áudio {result.audioExt.toUpperCase()} gerado ({formatBytes(result.audioBytes)})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {result.srtUrlHeader && (
                    <a
                      href={result.srtUrlHeader}
                      download="voxai-legendas.srt"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A2030] border border-[#2B3347] text-xs font-medium text-[#CBD5E8] hover:text-white hover:border-[#4F7CFF]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Baixar SRT</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      triggerMp3Download(result.audioUrl!, `voxai-api-teste.${result.audioExt}`)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A2030] border border-[#2B3347] text-xs font-medium text-white hover:border-[#4F7CFF]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Baixar {result.audioExt.toUpperCase()}</span>
                  </button>
                </div>
              </div>
              <audio controls src={result.audioUrl} className="w-full h-10" />
            </div>
          ) : (
            <pre className="p-4 max-h-[380px] overflow-auto text-xs leading-6 font-mono text-[#D5DDF0]">
              {result.jsonText}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
