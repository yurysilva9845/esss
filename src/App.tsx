import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Globe, Menu, Plus, X } from 'lucide-react';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { DocumentationView } from './components/docs/DocumentationView';
import { HistoryView } from './components/HistoryView';
import { Sidebar, type WorkspaceTab } from './components/Sidebar';
import { StudioEditor } from './components/StudioEditor';
import { VoiceLibrary } from './components/VoiceLibrary';
import { DEFAULT_VOICE_TEST_TEXT, SAMPLE_SCRIPTS } from './constants/directionTags';
import {
  VoxApiError,
  createVoice,
  fetchConfig,
  fetchCustomVoices,
  fetchHealth,
  fetchHistory,
  removeHistoryEntry,
  removeVoice,
  synthesizeAudio,
} from './services/api';
import type {
  ActiveAudioTrack,
  ApiErrorPayload,
  CreateVoicePayload,
  HealthResponse,
  HistoryEntry,
  PublicConfig,
  VoiceItem,
} from './types/voxai';

const STORAGE_KEYS = {
  draftText: 'voxai_draft_text_v1',
  selectedVoiceJson: 'voxai_selected_voice_obj_v2',
  speed: 'voxai_speed_v1',
  bitrate: 'voxai_bitrate_v1',
  mode: 'voxai_mode_v1',
  saveToHistory: 'voxai_save_history_v1',
};

const DEFAULT_SARAH_VOICE: VoiceItem = {
  id: 'voice-sarah-default',
  voice_id: '933563129e564b19a115bedd57b7406a',
  reference_id: '933563129e564b19a115bedd57b7406a',
  name: 'Sarah',
  language: 'Multilíngue (PT-BR / EN)',
  languages: ['pt', 'en'],
  gender: 'female',
  description:
    'Voz oficial da documentação Fish Audio. Tom natural, articulado e expressivo, ideal para narrações, diálogos e validação do modelo S3 Pro Free.',
  category: 'Conversacional',
  tags: ['female', 'conversational', 'natural', 'multilingual'],
  avatar: null,
  author: { id: 'fish-audio', name: 'Fish Audio', avatar: null },
  like_count: 0,
  task_count: 0,
  sample_audio_url: null,
  sample_text: null,
  samples: [],
  isDefault: true,
  source: 'custom',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function readStoredString(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function readStoredNumber(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function readStoredVoice(): VoiceItem {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.selectedVoiceJson);
    if (!raw) return DEFAULT_SARAH_VOICE;
    const parsed = JSON.parse(raw) as Partial<VoiceItem>;
    if (parsed && typeof parsed.voice_id === 'string' && typeof parsed.name === 'string') {
      return {
        ...DEFAULT_SARAH_VOICE,
        ...parsed,
        voice_id: parsed.voice_id,
        reference_id: parsed.reference_id ?? parsed.voice_id,
      };
    }
  } catch {
    // fallback para Sarah
  }
  return DEFAULT_SARAH_VOICE;
}

function getInitialTabFromPath(): WorkspaceTab {
  if (typeof window === 'undefined') return 'studio';
  const path = window.location.pathname.toLowerCase();
  if (path === '/documentation' || path.startsWith('/documentation/')) {
    return 'documentation';
  }
  return 'studio';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(getInitialTabFromPath);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const [customVoices, setCustomVoices] = useState<VoiceItem[]>([DEFAULT_SARAH_VOICE]);
  const [selectedVoice, setSelectedVoice] = useState<VoiceItem>(readStoredVoice);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const [text, setText] = useState<string>(() =>
    readStoredString(STORAGE_KEYS.draftText, SAMPLE_SCRIPTS[0].text)
  );
  const [speed, setSpeed] = useState<number>(() => {
    const val = readStoredNumber(STORAGE_KEYS.speed, 1.0);
    return val >= 0.5 && val <= 2.0 ? val : 1.0;
  });
  const [bitrate, setBitrate] = useState<64 | 128 | 192>(() => {
    const val = readStoredNumber(STORAGE_KEYS.bitrate, 128);
    return val === 64 || val === 192 ? val : 128;
  });
  const [mode, setMode] = useState<'standard' | 'stream'>(() =>
    readStoredString(STORAGE_KEYS.mode, 'standard') === 'stream' ? 'stream' : 'standard'
  );
  const [saveToHistory, setSaveToHistory] = useState<boolean>(() =>
    readStoredString(STORAGE_KEYS.saveToHistory, 'true') !== 'false'
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [streamBytes, setStreamBytes] = useState(0);
  const [testingVoiceId, setTestingVoiceId] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorPayload | null>(null);
  const [voiceFormOpen, setVoiceFormOpen] = useState(false);

  const [activeTrack, setActiveTrack] = useState<ActiveAudioTrack | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);
  const objectUrlRef = useRef<string | null>(null);

  const navigateTab = useCallback((nextTab: WorkspaceTab) => {
    setActiveTab(nextTab);
    setError(null);
    if (typeof window !== 'undefined') {
      const targetPath = nextTab === 'documentation' ? '/documentation' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getInitialTabFromPath());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const replaceActiveTrack = useCallback((nextTrack: ActiveAudioTrack, autoPlay = true) => {
    if (objectUrlRef.current && objectUrlRef.current !== nextTrack.url) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (nextTrack.isObjectUrl) {
      objectUrlRef.current = nextTrack.url;
    }
    setActiveTrack(nextTrack);
    if (autoPlay) {
      setAutoPlaySignal((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  // Persiste preferências e a voz selecionada da biblioteca no navegador (nenhuma credencial é salva)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.draftText, text);
      localStorage.setItem(STORAGE_KEYS.selectedVoiceJson, JSON.stringify(selectedVoice));
      localStorage.setItem(STORAGE_KEYS.speed, String(speed));
      localStorage.setItem(STORAGE_KEYS.bitrate, String(bitrate));
      localStorage.setItem(STORAGE_KEYS.mode, mode);
      localStorage.setItem(STORAGE_KEYS.saveToHistory, String(saveToHistory));
    } catch {
      // ignora restrições de storage
    }
  }, [text, selectedVoice, speed, bitrate, mode, saveToHistory]);

  const refreshHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const h = await fetchHealth();
      setHealth(h);
    } catch {
      setHealth(null);
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const list = await fetchHistory();
      setHistory(list);
    } catch {
      // mantém histórico anterior em caso de falha transitória
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setHistoryLoading(true);
    const [healthRes, configRes, voicesRes, historyRes] = await Promise.allSettled([
      fetchHealth(),
      fetchConfig(),
      fetchCustomVoices(),
      fetchHistory(),
    ]);

    if (healthRes.status === 'fulfilled') setHealth(healthRes.value);
    if (configRes.status === 'fulfilled') setConfig(configRes.value);
    if (voicesRes.status === 'fulfilled' && voicesRes.value.length > 0) {
      setCustomVoices(voicesRes.value);
    }
    if (historyRes.status === 'fulfilled') {
      setHistory(historyRes.value);
    }
    setHistoryLoading(false);
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const mapErrorToPayload = (err: unknown): ApiErrorPayload => {
    if (err instanceof VoxApiError) {
      return {
        error: err.message,
        code: err.code,
        status: err.status,
        details: err.details,
      };
    }
    return {
      error: err instanceof Error ? err.message : 'Erro inesperado ao comunicar com o servidor.',
      code: 'CLIENT_ERROR',
      status: 0,
    };
  };

  const handleGenerate = async () => {
    if (!text.trim() || isGenerating) return;
    setError(null);
    setIsGenerating(true);
    setStreamBytes(0);

    try {
      const result = await synthesizeAudio({
        text,
        voice_id: selectedVoice.voice_id,
        voice_name: selectedVoice.name,
        speed,
        mp3_bitrate: bitrate,
        saveToHistory,
        mode,
        onStreamProgress: (bytes) => setStreamBytes(bytes),
      });

      const titleSnippet = text.replace(/\s+/g, ' ').trim().slice(0, 48);
      replaceActiveTrack({
        id: result.historyId ?? `live-${Date.now()}`,
        title: titleSnippet.length >= 48 ? `${titleSnippet}…` : titleSnippet,
        text,
        voiceName: selectedVoice.name,
        referenceId: selectedVoice.voice_id,
        model: result.model,
        speed,
        bitrate,
        sizeBytes: result.sizeBytes,
        mode,
        url: result.objectUrl,
        isObjectUrl: true,
        createdAt: new Date().toISOString(),
      });

      if (saveToHistory) {
        await refreshHistory();
      }
    } catch (err) {
      setError(mapErrorToPayload(err));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTestVoice = async (voice: VoiceItem) => {
    if (testingVoiceId || isGenerating) return;
    setError(null);
    setTestingVoiceId(voice.voice_id);

    try {
      const result = await synthesizeAudio({
        text: DEFAULT_VOICE_TEST_TEXT,
        voice_id: voice.voice_id,
        voice_name: voice.name,
        speed: 1.0,
        mp3_bitrate: 128,
        saveToHistory: false,
        mode: 'standard',
      });

      replaceActiveTrack({
        id: `test-${voice.voice_id}-${Date.now()}`,
        title: `Teste de voz — ${voice.name}`,
        text: DEFAULT_VOICE_TEST_TEXT,
        voiceName: voice.name,
        referenceId: voice.voice_id,
        model: result.model,
        speed: 1.0,
        bitrate: 128,
        sizeBytes: result.sizeBytes,
        mode: 'standard',
        url: result.objectUrl,
        isObjectUrl: true,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(mapErrorToPayload(err));
    } finally {
      setTestingVoiceId(null);
    }
  };

  const handleCreateCustomVoice = async (payload: CreateVoicePayload) => {
    const created = await createVoice(payload);
    setCustomVoices((prev) => [...prev, created]);
    setSelectedVoice(created);
  };

  const handleDeleteCustomVoice = async (id: string) => {
    setError(null);
    try {
      await removeVoice(id);
      setCustomVoices((prev) => {
        const next = prev.filter((v) => v.id !== id);
        if (selectedVoice.id === id && next[0]) {
          setSelectedVoice(next[0]);
        }
        return next;
      });
    } catch (err) {
      setError(mapErrorToPayload(err));
    }
  };

  const handlePlayHistoryEntry = (entry: HistoryEntry) => {
    const titleSnippet = entry.text.replace(/\s+/g, ' ').trim().slice(0, 48);
    replaceActiveTrack({
      id: entry.id,
      title: titleSnippet.length >= 48 ? `${titleSnippet}…` : titleSnippet,
      text: entry.text,
      voiceName: entry.voiceName,
      referenceId: entry.referenceId,
      model: entry.model,
      speed: entry.speed,
      bitrate: entry.bitrate,
      sizeBytes: entry.sizeBytes,
      mode: entry.mode,
      url: entry.audioUrl,
      isObjectUrl: false,
      createdAt: entry.createdAt,
    });
  };

  const handleReuseInStudio = (entry: HistoryEntry) => {
    setText(entry.text);
    setSpeed(entry.speed);
    if (entry.bitrate === 64 || entry.bitrate === 128 || entry.bitrate === 192) {
      setBitrate(entry.bitrate);
    }
    const existing = customVoices.find((v) => v.voice_id === entry.referenceId);
    if (existing) {
      setSelectedVoice(existing);
    } else {
      setSelectedVoice({
        ...DEFAULT_SARAH_VOICE,
        id: entry.referenceId,
        voice_id: entry.referenceId,
        reference_id: entry.referenceId,
        name: entry.voiceName,
        description: 'Voz restaurada a partir do histórico de gerações.',
        source: 'fish_audio',
        isDefault: false,
      });
    }
    navigateTab('studio');
  };

  const handleDeleteHistory = async (id: string) => {
    setError(null);
    try {
      await removeHistoryEntry(id);
      setHistory((prev) => prev.filter((item) => item.id !== id));
      if (activeTrack?.id === id) {
        setActiveTrack(null);
      }
    } catch (err) {
      setError(mapErrorToPayload(err));
    }
  };

  const pageTitle =
    activeTab === 'studio'
      ? 'Estúdio de Voz'
      : activeTab === 'voices'
        ? 'Biblioteca de Vozes Fish Audio'
        : activeTab === 'history'
          ? 'Histórico de Gerações'
          : 'Documentação da API';

  return (
    <div className="min-h-screen h-screen flex overflow-hidden bg-[#0B0D11] text-[#F1F4F9]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={navigateTab}
        historyCount={history.length}
        config={config}
        health={health}
        healthLoading={healthLoading}
        onRefreshHealth={() => void refreshHealth()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar limpa */}
        <header className="h-16 shrink-0 border-b border-[#202533] bg-[#0E1117] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegação"
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A0B8] hover:bg-[#191E2A] hover:text-white transition-colors shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-[#F4F6FA] truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#94A0B8] whitespace-nowrap">
              <Globe className="h-3.5 w-3.5 text-[#4F7CFF]" />
              <span className="font-medium text-[#DCE3F0]">
                {config?.modelDisplayName ?? 'Fish Audio — S3 Pro Free'}
              </span>
              <span aria-hidden="true">·</span>
              <span>API externa</span>
            </div>

            {activeTab === 'voices' && (
              <button
                type="button"
                onClick={() => setVoiceFormOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Cadastrar ID</span>
              </button>
            )}

            {activeTab === 'documentation' && (
              <a
                href="/docs"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span>Abrir Swagger UI</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </header>

        {/* Área de conteúdo principal */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="max-w-[1280px] mx-auto space-y-5">
            {error && activeTab !== 'studio' && (
              <div
                role="alert"
                className="rounded-lg border border-[#EF4444]/35 bg-[#241318] p-4 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <AlertCircle className="h-4 w-4 text-[#F87171] shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm font-semibold text-[#FECACA]">
                      Erro na operação ({error.code})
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
                  onClick={() => setError(null)}
                  aria-label="Fechar aviso"
                  className="text-[#FCA5A5] hover:text-white transition-colors shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {activeTab === 'studio' && (
              <StudioEditor
                text={text}
                onChangeText={setText}
                quickVoices={customVoices}
                selectedVoice={selectedVoice}
                onSelectVoice={setSelectedVoice}
                speed={speed}
                onChangeSpeed={setSpeed}
                bitrate={bitrate}
                onChangeBitrate={setBitrate}
                mode={mode}
                onChangeMode={setMode}
                saveToHistory={saveToHistory}
                onChangeSaveToHistory={setSaveToHistory}
                config={config}
                backendOnline={health !== null}
                apiKeyConfigured={health?.apiKeyConfigured ?? false}
                isGenerating={isGenerating}
                streamBytes={streamBytes}
                error={error}
                onDismissError={() => setError(null)}
                onGenerate={() => void handleGenerate()}
                onTestVoice={(voice) => void handleTestVoice(voice)}
                testingVoiceId={testingVoiceId}
                onOpenVoiceLibrary={() => navigateTab('voices')}
              />
            )}

            {activeTab === 'voices' && (
              <VoiceLibrary
                selectedVoice={selectedVoice}
                customVoices={customVoices}
                onSelectForStudio={(voice, goToStudio) => {
                  setSelectedVoice(voice);
                  if (goToStudio) {
                    navigateTab('studio');
                  }
                }}
                onTestVoiceWithSynth={(voice) => void handleTestVoice(voice)}
                testingVoiceId={testingVoiceId}
                onCreateCustomVoice={handleCreateCustomVoice}
                onDeleteCustomVoice={handleDeleteCustomVoice}
                isFormOpen={voiceFormOpen}
                onToggleForm={setVoiceFormOpen}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                items={history}
                loading={historyLoading}
                activeTrackId={activeTrack?.id ?? null}
                onPlayEntry={handlePlayHistoryEntry}
                onReuseInStudio={handleReuseInStudio}
                onDeleteEntry={handleDeleteHistory}
                onGoToStudio={() => navigateTab('studio')}
              />
            )}

            {activeTab === 'documentation' && <DocumentationView config={config} />}
          </div>
        </main>

        {/* Player de áudio fixo no rodapé (oculto na documentação para leitura limpa quando não há áudio ativo) */}
        {(activeTab !== 'documentation' || activeTrack) && (
          <AudioPlayerBar track={activeTrack} autoPlaySignal={autoPlaySignal} />
        )}
      </div>
    </div>
  );
}
