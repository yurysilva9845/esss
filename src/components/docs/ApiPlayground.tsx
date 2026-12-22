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

type PlaygroundEndpoint =
  | 'GET /api/voices'
  | 'GET /api/voices/languages'
  | 'POST /api/synthesize'
  | 'GET /api/health'
  | 'GET /api/config';

const ENDPOINTS: { id: PlaygroundEndpoint; method: 'GET' | 'POST'; path: string; summary: string }[] = [
  {
    id: 'GET /api/voices',
    method: 'GET',
    path: '/api/voices',
    summary: 'Pesquisar vozes com filtros e paginação',
  },
  {
    id: 'GET /api/voices/languages',
    method: 'GET',
    path: '/api/voices/languages',
    summary: 'Listar idiomas disponíveis dinamicamente',
  },
  {
    id: 'POST /api/synthesize',
    method: 'POST',
    path: '/api/synthesize',
    summary: 'Gerar áudio MP3 natural (s3-pro-free)',
  },
  {
    id: 'GET /api/health',
    method: 'GET',
    path: '/api/health',
    summary: 'Verificar saúde do backend',
  },
  {
    id: 'GET /api/config',
    method: 'GET',
    path: '/api/config',
    summary: 'Consultar configurações públicas',
  },
];

interface PlaygroundResponse {
  status: number;
  statusText: string;
  durationMs: number;
  contentType: string;
  url: string;
  jsonText: string | null;
  audioUrl: string | null;
  audioBytes: number;
}

export function ApiPlayground() {
  const [endpoint, setEndpoint] = useState<PlaygroundEndpoint>('GET /api/voices');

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

  // Parâmetros de POST /api/synthesize
  const [synthText, setSynthText] = useState('Olá! Esta é uma demonstração interativa da API do VoxAI Studio.');
  const [voiceId, setVoiceId] = useState('933563129e564b19a115bedd57b7406a');
  const [speed, setSpeed] = useState('1.0');

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PlaygroundResponse | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  const buildRequestUrl = (): string => {
    if (endpoint === 'GET /api/voices') {
      const qs = new URLSearchParams();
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
      const str = qs.toString();
      return str ? `/api/voices?${str}` : '/api/voices';
    }
    if (endpoint === 'GET /api/voices/languages') return '/api/voices/languages';
    if (endpoint === 'POST /api/synthesize') return '/api/synthesize';
    if (endpoint === 'GET /api/health') return '/api/health';
    return '/api/config';
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }

    const url = buildRequestUrl();
    const isPost = endpoint === 'POST /api/synthesize';
    const started = performance.now();

    try {
      const response = await fetch(url, {
        method: isPost ? 'POST' : 'GET',
        headers: isPost ? { 'Content-Type': 'application/json' } : undefined,
        body: isPost
          ? JSON.stringify({
              text: synthText,
              voice_id: voiceId.trim() || undefined,
              speed: Number(speed) || 1.0,
              saveToHistory: false,
            })
          : undefined,
      });

      const durationMs = Math.round(performance.now() - started);
      const contentType = response.headers.get('content-type') || 'desconhecido';

      if (contentType.toLowerCase().includes('audio/')) {
        const buffer = await response.arrayBuffer();
        const blob = new Blob([buffer], { type: 'audio/mpeg' });
        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;

        setResult({
          status: response.status,
          statusText: response.statusText,
          durationMs,
          contentType,
          url,
          jsonText: null,
          audioUrl: objectUrl,
          audioBytes: blob.size,
        });
      } else {
        const rawText = await response.text();
        let formatted = rawText;
        try {
          formatted = JSON.stringify(JSON.parse(rawText), null, 2);
        } catch {
          // mantém texto bruto
        }
        setResult({
          status: response.status,
          statusText: response.statusText,
          durationMs,
          contentType,
          url,
          jsonText: formatted,
          audioUrl: null,
          audioBytes: 0,
        });
      }
    } catch {
      setResult({
        status: 0,
        statusText: 'Erro de rede',
        durationMs: Math.round(performance.now() - started),
        contentType: 'text/plain',
        url,
        jsonText: JSON.stringify(
          { error: 'Não foi possível conectar ao servidor da API.' },
          null,
          2
        ),
        audioUrl: null,
        audioBytes: 0,
      });
    } finally {
      setRunning(false);
    }
  };

  const handleCopyJson = async () => {
    if (!result?.jsonText) return;
    try {
      await navigator.clipboard.writeText(result.jsonText);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1600);
    } catch {
      // ignora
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
        <h3 className="text-base font-semibold text-[#F4F6FA]">Experimentar API</h3>
        <p className="text-xs text-[#8B97AE]">
          Execute chamadas reais diretamente contra o backend do VoxAI Studio, inspecione o status HTTP, visualize o JSON retornado e reproduza ou baixe o MP3 gerado.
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
        {endpoint === 'GET /api/voices' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[#8B97AE]">search</label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ex.: narração"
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
            <label className="flex items-center gap-2 text-xs text-[#CBD5E8] pt-1">
              <input
                type="checkbox"
                checked={hasSample}
                onChange={(e) => setHasSample(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#4F7CFF]"
              />
              <span>has_sample=true (apenas com amostra)</span>
            </label>
          </div>
        )}

        {endpoint === 'POST /api/synthesize' && (
          <div className="space-y-3">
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
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1D2331]">
          <code className="text-xs font-mono text-[#94A0B8] break-all">
            {endpoint.startsWith('POST') ? 'POST' : 'GET'} {buildRequestUrl()}
          </code>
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
      </form>

      {/* Resultado real */}
      {result && (
        <div className="rounded-xl border border-[#222836] bg-[#0D1017] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-[#1D2230] bg-[#111520] text-xs font-mono tabular-nums">
            <div className="flex items-center gap-3">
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
                    <span>Copiar JSON</span>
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
                  <span>Áudio MP3 gerado ({formatBytes(result.audioBytes)})</span>
                </div>
                <button
                  type="button"
                  onClick={() => triggerMp3Download(result.audioUrl!, 'voxai-api-teste.mp3')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A2030] border border-[#2B3347] text-xs font-medium text-white hover:border-[#4F7CFF]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Baixar MP3</span>
                </button>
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
