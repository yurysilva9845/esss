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
  isAbortError,
  removeHistoryEntry,
  removeVoice,
  synthesizeAudio,
} from './services/api';
import type {
  ActiveAudioTrack,
  ApiErrorPayload,
  CreateVoicePayload,
  FreeTtsOutputFormat,
  HealthResponse,
  HistoryEntry,
  PublicConfig,
  SpeechifyAudioFormat,
  SpeechifyModel,
  TtsProvider,
  VoiceItem,
} from './types/voxai';

const STORAGE_KEYS = {
  provider: 'voxai_provider_v1',
  draftText: 'voxai_draft_text_v1',
  selectedVoiceJson: 'voxai_selected_voice_obj_v2',
  selectedFreeTtsVoiceJson: 'voxai_selected_freetts_voice_v1',
  selectedSpeechifyVoiceJson: 'voxai_selected_speechify_voice_v1',
  speechifyModel: 'voxai_speechify_model_v1',
  speechifyFormat: 'voxai_speechify_format_v1',
  speechifyLanguage: 'voxai_speechify_language_v1',
  speed: 'voxai_speed_v1',
  pitch: 'voxai_pitch_v1',
  outputFormat: 'voxai_output_format_v1',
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
  provider: 'fish_audio',
  source: 'custom',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const QUICK_FREETTS_VOICES: VoiceItem[] = [
  {
    id: 'freetts-pt-BR-FranciscaNeural',
    voice_id: 'pt-BR-FranciscaNeural',
    reference_id: 'pt-BR-FranciscaNeural',
    name: 'Francisca',
    language: 'Português (Brasil)',
    languages: ['pt'],
    locale: 'pt-BR',
    gender: 'female',
    description: 'Voz neural brasileira natural e amigável disponível no plano gratuito FreeTTS.',
    category: 'General',
    tags: ['friendly', 'positive', 'free'],
    avatar: null,
    author: { id: 'freetts', name: 'FreeTTS Gratuito', avatar: null },
    like_count: 0,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    requiresPro: false,
    tier: 'standard',
    provider: 'freetts',
    source: 'freetts',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'freetts-pt-BR-AntonioNeural',
    voice_id: 'pt-BR-AntonioNeural',
    reference_id: 'pt-BR-AntonioNeural',
    name: 'Antonio',
    language: 'Português (Brasil)',
    languages: ['pt'],
    locale: 'pt-BR',
    gender: 'male',
    description: 'Voz neural masculina brasileira clara e articulada (nível gratuito FreeTTS).',
    category: 'General',
    tags: ['friendly', 'positive', 'free'],
    avatar: null,
    author: { id: 'freetts', name: 'FreeTTS Gratuito', avatar: null },
    like_count: 0,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    requiresPro: false,
    tier: 'standard',
    provider: 'freetts',
    source: 'freetts',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'freetts-en-US-JennyNeural',
    voice_id: 'en-US-JennyNeural',
    reference_id: 'en-US-JennyNeural',
    name: 'Jenny',
    language: 'Inglês (en-US)',
    languages: ['en'],
    locale: 'en-US',
    gender: 'female',
    description: 'Voz padrão oficial da FreeTTS API. Amigável e conversacional.',
    category: 'General',
    tags: ['friendly', 'conversational', 'free'],
    avatar: null,
    author: { id: 'freetts', name: 'FreeTTS Gratuito', avatar: null },
    like_count: 0,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    requiresPro: false,
    tier: 'standard',
    provider: 'freetts',
    source: 'freetts',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'freetts-en-US-GuyNeural',
    voice_id: 'en-US-GuyNeural',
    reference_id: 'en-US-GuyNeural',
    name: 'Guy',
    language: 'Inglês (en-US)',
    languages: ['en'],
    locale: 'en-US',
    gender: 'male',
    description: 'Voz neural masculina natural, estilo apresentador de notícias.',
    category: 'News',
    tags: ['news', 'natural', 'free'],
    avatar: null,
    author: { id: 'freetts', name: 'FreeTTS Gratuito', avatar: null },
    like_count: 0,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    requiresPro: false,
    tier: 'standard',
    provider: 'freetts',
    source: 'freetts',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'freetts-es-ES-ElviraNeural',
    voice_id: 'es-ES-ElviraNeural',
    reference_id: 'es-ES-ElviraNeural',
    name: 'Elvira',
    language: 'Espanhol (es-ES)',
    languages: ['es'],
    locale: 'es-ES',
    gender: 'female',
    description: 'Voz neural espanhola natural disponível no plano gratuito FreeTTS.',
    category: 'General',
    tags: ['friendly', 'free'],
    avatar: null,
    author: { id: 'freetts', name: 'FreeTTS Gratuito', avatar: null },
    like_count: 0,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    requiresPro: false,
    tier: 'standard',
    provider: 'freetts',
    source: 'freetts',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const QUICK_SPEECHIFY_VOICES: VoiceItem[] = [
  {
    id: 'speechify-fabio-agent',
    voice_id: 'fabio-agent',
    reference_id: 'fabio-agent',
    name: 'Fábio',
    language: 'Português (Brasil)',
    languages: ['pt'],
    locale: 'pt-BR',
    gender: 'male',
    description: 'Voz oficial Speechify Staff Pick #1 para Português do Brasil (Simba 3.5 e 3.0).',
    category: 'Staff Pick #1',
    tags: ['pt-BR', 'simba-3.5', 'simba-3.0'],
    avatar: null,
    author: { id: 'speechify', name: 'Speechify Oficial', avatar: null },
    like_count: 920,
    task_count: 0,
    sample_audio_url: 'https://docs.speechify.ai/voices/fabio-agent.mp3',
    sample_text: null,
    samples: [{ title: 'Prévia oficial', text: '', audio: 'https://docs.speechify.ai/voices/fabio-agent.mp3' }],
    staff_pick_rank: 1,
    speechifyModels: ['simba-3.5', 'simba-3.0'],
    voiceType: 'shared',
    provider: 'speechify',
    source: 'speechify',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'speechify-leticia-agent',
    voice_id: 'leticia-agent',
    reference_id: 'leticia-agent',
    name: 'Letícia',
    language: 'Português (Brasil)',
    languages: ['pt'],
    locale: 'pt-BR',
    gender: 'female',
    description: 'Voz feminina brasileira oficial Speechify Staff Pick #2 (Simba 3.5 e 3.0).',
    category: 'Staff Pick #2',
    tags: ['pt-BR', 'simba-3.5', 'simba-3.0'],
    avatar: null,
    author: { id: 'speechify', name: 'Speechify Oficial', avatar: null },
    like_count: 840,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    staff_pick_rank: 2,
    speechifyModels: ['simba-3.5', 'simba-3.0'],
    voiceType: 'shared',
    provider: 'speechify',
    source: 'speechify',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'speechify-madalena',
    voice_id: 'madalena',
    reference_id: 'madalena',
    name: 'Madalena',
    language: 'Português (Portugal)',
    languages: ['pt'],
    locale: 'pt-PT',
    gender: 'female',
    description: 'Voz oficial Speechify Staff Pick #1 para Português de Portugal (Simba 3.5).',
    category: 'Staff Pick #1',
    tags: ['pt-PT', 'simba-3.5'],
    avatar: null,
    author: { id: 'speechify', name: 'Speechify Oficial', avatar: null },
    like_count: 920,
    task_count: 0,
    sample_audio_url: 'https://docs.speechify.ai/voices/madalena.mp3',
    sample_text: null,
    samples: [{ title: 'Prévia oficial', text: '', audio: 'https://docs.speechify.ai/voices/madalena.mp3' }],
    staff_pick_rank: 1,
    speechifyModels: ['simba-3.5'],
    voiceType: 'shared',
    provider: 'speechify',
    source: 'speechify',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'speechify-harper_32',
    voice_id: 'harper_32',
    reference_id: 'harper_32',
    name: 'Harper',
    language: 'Inglês (EUA)',
    languages: ['en'],
    locale: 'en-US',
    gender: 'female',
    description: 'Voz oficial Speechify Staff Pick #1 para Inglês Americano (Simba 3.5, 3.2 e 3.0).',
    category: 'Staff Pick #1',
    tags: ['en-US', 'simba-3.5', 'simba-3.2', 'simba-3.0'],
    avatar: null,
    author: { id: 'speechify', name: 'Speechify Oficial', avatar: null },
    like_count: 920,
    task_count: 0,
    sample_audio_url: 'https://docs.speechify.ai/voices/harper_32.mp3',
    sample_text: null,
    samples: [{ title: 'Prévia oficial', text: '', audio: 'https://docs.speechify.ai/voices/harper_32.mp3' }],
    staff_pick_rank: 1,
    speechifyModels: ['simba-3.5', 'simba-3.2', 'simba-3.0'],
    voiceType: 'shared',
    provider: 'speechify',
    source: 'speechify',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'speechify-wyatt_32',
    voice_id: 'wyatt_32',
    reference_id: 'wyatt_32',
    name: 'Wyatt',
    language: 'Inglês (EUA)',
    languages: ['en'],
    locale: 'en-US',
    gender: 'male',
    description: 'Voz masculina oficial Speechify Staff Pick #2 para Inglês Americano (Simba 3.5, 3.2 e 3.0).',
    category: 'Staff Pick #2',
    tags: ['en-US', 'simba-3.5', 'simba-3.2', 'simba-3.0'],
    avatar: null,
    author: { id: 'speechify', name: 'Speechify Oficial', avatar: null },
    like_count: 840,
    task_count: 0,
    sample_audio_url: 'https://docs.speechify.ai/voices/wyatt_32.mp3',
    sample_text: null,
    samples: [{ title: 'Prévia oficial', text: '', audio: 'https://docs.speechify.ai/voices/wyatt_32.mp3' }],
    staff_pick_rank: 2,
    speechifyModels: ['simba-3.5', 'simba-3.2', 'simba-3.0'],
    voiceType: 'shared',
    provider: 'speechify',
    source: 'speechify',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'speechify-beatrice_32',
    voice_id: 'beatrice_32',
    reference_id: 'beatrice_32',
    name: 'Beatrice',
    language: 'Inglês (Reino Unido)',
    languages: ['en'],
    locale: 'en-GB',
    gender: 'female',
    description: 'Voz britânica oficial Speechify Staff Pick #1 (Simba 3.5, 3.2 e 3.0).',
    category: 'Staff Pick #1',
    tags: ['en-GB', 'simba-3.5', 'simba-3.2', 'simba-3.0'],
    avatar: null,
    author: { id: 'speechify', name: 'Speechify Oficial', avatar: null },
    like_count: 920,
    task_count: 0,
    sample_audio_url: 'https://docs.speechify.ai/voices/beatrice_32.mp3',
    sample_text: null,
    samples: [{ title: 'Prévia oficial', text: '', audio: 'https://docs.speechify.ai/voices/beatrice_32.mp3' }],
    staff_pick_rank: 1,
    speechifyModels: ['simba-3.5', 'simba-3.2', 'simba-3.0'],
    voiceType: 'shared',
    provider: 'speechify',
    source: 'speechify',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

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

function readStoredVoice(key: string, fallback: VoiceItem): VoiceItem {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<VoiceItem>;
    if (parsed && typeof parsed.voice_id === 'string' && typeof parsed.name === 'string') {
      return {
        ...fallback,
        ...parsed,
        voice_id: parsed.voice_id,
        reference_id: parsed.reference_id ?? parsed.voice_id,
      };
    }
  } catch {
    // fallback
  }
  return fallback;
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

  const [provider, setProvider] = useState<TtsProvider>(() => {
    const raw = readStoredString(STORAGE_KEYS.provider, 'fish_audio');
    return raw === 'freetts' || raw === 'speechify' ? raw : 'fish_audio';
  });
  const [libraryInitialTab, setLibraryInitialTab] = useState<
    'fish' | 'freetts' | 'speechify' | 'custom'
  >('fish');

  const [customVoices, setCustomVoices] = useState<VoiceItem[]>([DEFAULT_SARAH_VOICE]);
  const [selectedFishVoice, setSelectedFishVoice] = useState<VoiceItem>(() =>
    readStoredVoice(STORAGE_KEYS.selectedVoiceJson, DEFAULT_SARAH_VOICE)
  );
  const [selectedFreeTtsVoice, setSelectedFreeTtsVoice] = useState<VoiceItem>(() =>
    readStoredVoice(STORAGE_KEYS.selectedFreeTtsVoiceJson, QUICK_FREETTS_VOICES[0])
  );
  const [selectedSpeechifyVoice, setSelectedSpeechifyVoice] = useState<VoiceItem>(() =>
    readStoredVoice(STORAGE_KEYS.selectedSpeechifyVoiceJson, QUICK_SPEECHIFY_VOICES[0])
  );
  const selectedVoice =
    provider === 'freetts'
      ? selectedFreeTtsVoice
      : provider === 'speechify'
        ? selectedSpeechifyVoice
        : selectedFishVoice;

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const [text, setText] = useState<string>(() =>
    readStoredString(STORAGE_KEYS.draftText, SAMPLE_SCRIPTS[0].text)
  );
  const [speed, setSpeed] = useState<number>(() => {
    const val = readStoredNumber(STORAGE_KEYS.speed, 1.0);
    return val >= 0.5 && val <= 2.0 ? val : 1.0;
  });
  const [pitch, setPitch] = useState<number>(() => {
    const val = readStoredNumber(STORAGE_KEYS.pitch, 0);
    return val >= -20 && val <= 20 ? Math.round(val) : 0;
  });
  const [outputFormat, setOutputFormat] = useState<FreeTtsOutputFormat>(() => {
    const raw = readStoredString(STORAGE_KEYS.outputFormat, 'mp3');
    return raw === 'mp3-hd' || raw === 'wav' || raw === 'ogg' ? raw : 'mp3';
  });
  const [speechifyModel, setSpeechifyModel] = useState<SpeechifyModel>(() => {
    const raw = readStoredString(STORAGE_KEYS.speechifyModel, 'simba-3.5');
    return raw === 'simba-3.2' || raw === 'simba-3.0' ? raw : 'simba-3.5';
  });
  const [speechifyFormat, setSpeechifyFormat] = useState<SpeechifyAudioFormat>(() => {
    const raw = readStoredString(STORAGE_KEYS.speechifyFormat, 'mp3');
    return raw === 'wav' || raw === 'ogg' || raw === 'aac' ? raw : 'mp3';
  });
  const [speechifyLanguage, setSpeechifyLanguage] = useState<string>(() =>
    readStoredString(STORAGE_KEYS.speechifyLanguage, '')
  );
  const [bitrate, setBitrate] = useState<64 | 128 | 192>(() => {
    const val = readStoredNumber(STORAGE_KEYS.bitrate, 128);
    return val === 64 || val === 192 ? val : 128;
  });
  const [mode, setMode] = useState<'standard' | 'stream'>(() =>
    readStoredString(STORAGE_KEYS.mode, 'stream') === 'standard' ? 'standard' : 'stream'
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
  const objectUrlsRef = useRef<string[]>([]);
  const synthesisInFlightRef = useRef(false);
  const synthesisSeqRef = useRef(0);
  const synthesisAbortRef = useRef<AbortController | null>(null);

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
    const keepUrls = new Set<string>([nextTrack.url]);
    if (nextTrack.downloadUrl) keepUrls.add(nextTrack.downloadUrl);

    for (const oldUrl of objectUrlsRef.current) {
      if (!keepUrls.has(oldUrl)) {
        URL.revokeObjectURL(oldUrl);
      }
    }
    const tracked: string[] = [];
    if (nextTrack.isObjectUrl) tracked.push(nextTrack.url);
    if (nextTrack.downloadUrl && nextTrack.downloadUrl.startsWith('blob:')) {
      tracked.push(nextTrack.downloadUrl);
    }
    objectUrlsRef.current = tracked;

    setActiveTrack(nextTrack);
    if (autoPlay) {
      setAutoPlaySignal((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    return () => {
      synthesisAbortRef.current?.abort();
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = [];
    };
  }, []);

  // Persiste texto com debounce (300ms) para evitar I/O síncrono no localStorage a cada tecla digitada
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.draftText, text);
      } catch {
        // ignora restrições de storage
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text]);

  // Persiste preferências e as vozes selecionadas por provedor apenas quando mudam
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.provider, provider);
      localStorage.setItem(STORAGE_KEYS.selectedVoiceJson, JSON.stringify(selectedFishVoice));
      localStorage.setItem(STORAGE_KEYS.selectedFreeTtsVoiceJson, JSON.stringify(selectedFreeTtsVoice));
      localStorage.setItem(STORAGE_KEYS.selectedSpeechifyVoiceJson, JSON.stringify(selectedSpeechifyVoice));
      localStorage.setItem(STORAGE_KEYS.speechifyModel, speechifyModel);
      localStorage.setItem(STORAGE_KEYS.speechifyFormat, speechifyFormat);
      localStorage.setItem(STORAGE_KEYS.speechifyLanguage, speechifyLanguage);
      localStorage.setItem(STORAGE_KEYS.speed, String(speed));
      localStorage.setItem(STORAGE_KEYS.pitch, String(pitch));
      localStorage.setItem(STORAGE_KEYS.outputFormat, outputFormat);
      localStorage.setItem(STORAGE_KEYS.bitrate, String(bitrate));
      localStorage.setItem(STORAGE_KEYS.mode, mode);
      localStorage.setItem(STORAGE_KEYS.saveToHistory, String(saveToHistory));
    } catch {
      // ignora restrições de storage
    }
  }, [
    provider,
    selectedFishVoice,
    selectedFreeTtsVoice,
    selectedSpeechifyVoice,
    speechifyModel,
    speechifyFormat,
    speechifyLanguage,
    speed,
    pitch,
    outputFormat,
    bitrate,
    mode,
    saveToHistory,
  ]);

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
    const trimmed = text.trim();
    // Guarda síncrona via ref impede chamadas duplicadas em cliques rápidos antes do re-render
    if (!trimmed || synthesisInFlightRef.current || isGenerating) return;

    synthesisInFlightRef.current = true;
    synthesisAbortRef.current?.abort();
    const controller = new AbortController();
    synthesisAbortRef.current = controller;
    const seq = ++synthesisSeqRef.current;

    setError(null);
    setIsGenerating(true);
    setStreamBytes(0);

    const reqProvider = provider;
    const reqText = text;
    const reqVoice = selectedVoice;
    const reqSpeed = speed;
    const reqPitch = pitch;
    const reqOutputFormat = outputFormat;
    const reqSpeechifyModel = speechifyModel;
    const reqSpeechifyFormat = speechifyFormat;
    const reqSpeechifyLanguage = speechifyLanguage;
    const reqBitrate = bitrate;
    const reqMode =
      reqProvider === 'freetts' || (reqProvider === 'speechify' && reqSpeechifyFormat === 'wav')
        ? 'standard'
        : mode;
    const reqSaveToHistory = saveToHistory;
    const titleSnippet = reqText.replace(/\s+/g, ' ').trim().slice(0, 48);
    const trackTitle = titleSnippet.length >= 48 ? `${titleSnippet}…` : titleSnippet;
    const trackCreatedAt = new Date().toISOString();
    let startedProgressivePlayback = false;

    try {
      const result = await synthesizeAudio({
        provider: reqProvider,
        text: reqText,
        voice_id: reqVoice.voice_id,
        voice_name: reqVoice.name,
        speed: reqSpeed,
        pitch: reqPitch,
        output_format: reqOutputFormat,
        speechify_model: reqSpeechifyModel,
        speechify_format: reqSpeechifyFormat,
        language: reqSpeechifyLanguage || undefined,
        mp3_bitrate: reqBitrate,
        saveToHistory: reqSaveToHistory,
        mode: reqMode,
        signal: controller.signal,
        onStreamProgress: (bytes) => {
          if (synthesisSeqRef.current === seq) {
            setStreamBytes(bytes);
          }
        },
        onProgressiveUrlReady: ({ streamUrl, model }) => {
          if (synthesisSeqRef.current !== seq) {
            URL.revokeObjectURL(streamUrl);
            return;
          }
          startedProgressivePlayback = true;
          replaceActiveTrack(
            {
              id: `stream-${Date.now()}`,
              title: trackTitle,
              text: reqText,
              voiceName: reqVoice.name,
              referenceId: reqVoice.voice_id,
              provider: reqProvider,
              model,
              format: 'mp3',
              speed: reqSpeed,
              bitrate: reqBitrate,
              sizeBytes: 0,
              mode: reqMode,
              url: streamUrl,
              isStreaming: true,
              isObjectUrl: true,
              createdAt: trackCreatedAt,
            },
            true
          );
        },
      });

      // Impede que uma solicitação obsoleta sobrescreva uma mais recente
      if (synthesisSeqRef.current !== seq) {
        URL.revokeObjectURL(result.objectUrl);
        if (result.progressiveStreamUrl) URL.revokeObjectURL(result.progressiveStreamUrl);
        return;
      }

      if (startedProgressivePlayback && result.progressiveStreamUrl) {
        replaceActiveTrack(
          {
            id: result.historyId ?? `live-${Date.now()}`,
            title: trackTitle,
            text: reqText,
            voiceName: reqVoice.name,
            referenceId: reqVoice.voice_id,
            provider: result.provider,
            model: result.model,
            format: result.format,
            speed: reqSpeed,
            bitrate: reqBitrate,
            sizeBytes: result.sizeBytes,
            mode: reqMode,
            url: result.progressiveStreamUrl,
            downloadUrl: result.objectUrl,
            srtUrl: result.srtUrl,
            isStreaming: false,
            isObjectUrl: true,
            createdAt: trackCreatedAt,
          },
          false
        );
      } else {
        replaceActiveTrack({
          id: result.historyId ?? `live-${Date.now()}`,
          title: trackTitle,
          text: reqText,
          voiceName: reqVoice.name,
          referenceId: reqVoice.voice_id,
          provider: result.provider,
          model: result.model,
          format: result.format,
          speed: reqSpeed,
          bitrate: reqBitrate,
          sizeBytes: result.sizeBytes,
          mode: reqMode,
          url: result.objectUrl,
          downloadUrl: result.objectUrl,
          srtUrl: result.srtUrl,
          isStreaming: false,
          isObjectUrl: true,
          createdAt: trackCreatedAt,
        });
      }

      // Atualiza o histórico em segundo plano sem atrasar a liberação do botão nem a reprodução
      if (reqSaveToHistory) {
        void refreshHistory();
      }
    } catch (err) {
      if (isAbortError(err) || synthesisSeqRef.current !== seq) {
        return;
      }
      setError(mapErrorToPayload(err));
    } finally {
      if (synthesisSeqRef.current === seq) {
        synthesisInFlightRef.current = false;
        setIsGenerating(false);
      }
    }
  };

  const handleTestVoice = async (voice: VoiceItem) => {
    if (synthesisInFlightRef.current || testingVoiceId || isGenerating) return;

    synthesisInFlightRef.current = true;
    synthesisAbortRef.current?.abort();
    const controller = new AbortController();
    synthesisAbortRef.current = controller;
    const seq = ++synthesisSeqRef.current;

    const voiceProvider: TtsProvider =
      voice.source === 'freetts' || voice.provider === 'freetts'
        ? 'freetts'
        : voice.source === 'speechify' || voice.provider === 'speechify'
          ? 'speechify'
          : 'fish_audio';

    setError(null);
    setTestingVoiceId(voice.voice_id);

    try {
      const result = await synthesizeAudio({
        provider: voiceProvider,
        text: DEFAULT_VOICE_TEST_TEXT,
        voice_id: voice.voice_id,
        voice_name: voice.name,
        speed: 1.0,
        pitch: 0,
        output_format: 'mp3',
        speechify_model: speechifyModel,
        speechify_format: 'mp3',
        language: voice.locale || undefined,
        mp3_bitrate: 128,
        saveToHistory: false,
        mode: 'standard',
        signal: controller.signal,
      });

      if (synthesisSeqRef.current !== seq) {
        URL.revokeObjectURL(result.objectUrl);
        return;
      }

      replaceActiveTrack({
        id: `test-${voice.voice_id}-${Date.now()}`,
        title: `Teste de voz — ${voice.name}`,
        text: DEFAULT_VOICE_TEST_TEXT,
        voiceName: voice.name,
        referenceId: voice.voice_id,
        provider: result.provider,
        model: result.model,
        format: result.format,
        speed: 1.0,
        bitrate: 128,
        sizeBytes: result.sizeBytes,
        mode: 'standard',
        url: result.objectUrl,
        downloadUrl: result.objectUrl,
        srtUrl: result.srtUrl,
        isObjectUrl: true,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      if (isAbortError(err) || synthesisSeqRef.current !== seq) {
        return;
      }
      setError(mapErrorToPayload(err));
    } finally {
      if (synthesisSeqRef.current === seq) {
        synthesisInFlightRef.current = false;
        setTestingVoiceId(null);
      }
    }
  };

  const handleCreateCustomVoice = async (payload: CreateVoicePayload) => {
    const created = await createVoice(payload);
    setCustomVoices((prev) => [...prev, created]);
    setSelectedFishVoice(created);
    setProvider('fish_audio');
  };

  const handleDeleteCustomVoice = async (id: string) => {
    setError(null);
    try {
      await removeVoice(id);
      setCustomVoices((prev) => {
        const next = prev.filter((v) => v.id !== id);
        if (selectedFishVoice.id === id && next[0]) {
          setSelectedFishVoice(next[0]);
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
      provider: entry.provider ?? 'fish_audio',
      model: entry.model,
      format: entry.format,
      speed: entry.speed,
      bitrate: entry.bitrate,
      sizeBytes: entry.sizeBytes,
      mode: entry.mode,
      url: entry.audioUrl,
      srtUrl: entry.srtUrl ?? null,
      isObjectUrl: false,
      createdAt: entry.createdAt,
    });
  };

  const handleReuseInStudio = (entry: HistoryEntry) => {
    setText(entry.text);
    setSpeed(entry.speed);
    if (typeof entry.pitch === 'number') {
      setPitch(entry.pitch);
    }
    const entryProvider: TtsProvider =
      entry.provider === 'freetts'
        ? 'freetts'
        : entry.provider === 'speechify'
          ? 'speechify'
          : 'fish_audio';
    setProvider(entryProvider);

    if (entryProvider === 'freetts') {
      const existingFree = QUICK_FREETTS_VOICES.find((v) => v.voice_id === entry.referenceId);
      if (existingFree) {
        setSelectedFreeTtsVoice(existingFree);
      } else {
        setSelectedFreeTtsVoice({
          ...QUICK_FREETTS_VOICES[0],
          id: `freetts-${entry.referenceId}`,
          voice_id: entry.referenceId,
          reference_id: entry.referenceId,
          name: entry.voiceName,
          description: 'Voz FreeTTS restaurada a partir do histórico.',
        });
      }
    } else if (entryProvider === 'speechify') {
      if (entry.model === 'simba-3.5' || entry.model === 'simba-3.2' || entry.model === 'simba-3.0') {
        setSpeechifyModel(entry.model);
      }
      const existingSp = QUICK_SPEECHIFY_VOICES.find((v) => v.voice_id === entry.referenceId);
      if (existingSp) {
        setSelectedSpeechifyVoice(existingSp);
      } else {
        setSelectedSpeechifyVoice({
          ...QUICK_SPEECHIFY_VOICES[0],
          id: `speechify-${entry.referenceId}`,
          voice_id: entry.referenceId,
          reference_id: entry.referenceId,
          name: entry.voiceName,
          description: 'Voz Speechify restaurada a partir do histórico.',
        });
      }
    } else {
      if (entry.bitrate === 64 || entry.bitrate === 128 || entry.bitrate === 192) {
        setBitrate(entry.bitrate);
      }
      const existing = customVoices.find((v) => v.voice_id === entry.referenceId);
      if (existing) {
        setSelectedFishVoice(existing);
      } else {
        setSelectedFishVoice({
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
        ? 'Biblioteca de Vozes'
        : activeTab === 'history'
          ? 'Histórico de Gerações'
          : 'Documentação da API';

  const activeProviderConfigured =
    provider === 'freetts'
      ? Boolean(health?.freettsApiKeyConfigured)
      : provider === 'speechify'
        ? Boolean(health?.speechifyApiKeyConfigured)
        : Boolean(health?.apiKeyConfigured);

  return (
    <div className="min-h-screen h-screen flex overflow-hidden bg-[#0B0D11] text-[#F1F4F9]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={navigateTab}
        activeProvider={provider}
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
                {provider === 'freetts'
                  ? 'FreeTTS API — Vozes Neurais'
                  : provider === 'speechify'
                    ? `Speechify API — ${speechifyModel}`
                    : (config?.modelDisplayName ?? 'Fish Audio — S3 Pro Free')}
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
                provider={provider}
                onChangeProvider={(nextProvider) => {
                  setError(null);
                  setProvider(nextProvider);
                }}
                text={text}
                onChangeText={setText}
                quickVoices={
                  provider === 'freetts'
                    ? QUICK_FREETTS_VOICES
                    : provider === 'speechify'
                      ? QUICK_SPEECHIFY_VOICES
                      : customVoices
                }
                selectedVoice={selectedVoice}
                onSelectVoice={(voice) => {
                  if (provider === 'freetts') {
                    setSelectedFreeTtsVoice(voice);
                  } else if (provider === 'speechify') {
                    setSelectedSpeechifyVoice(voice);
                  } else {
                    setSelectedFishVoice(voice);
                  }
                }}
                speed={speed}
                onChangeSpeed={setSpeed}
                pitch={pitch}
                onChangePitch={setPitch}
                outputFormat={outputFormat}
                onChangeOutputFormat={setOutputFormat}
                speechifyModel={speechifyModel}
                onChangeSpeechifyModel={setSpeechifyModel}
                speechifyFormat={speechifyFormat}
                onChangeSpeechifyFormat={setSpeechifyFormat}
                speechifyLanguage={speechifyLanguage}
                onChangeSpeechifyLanguage={setSpeechifyLanguage}
                bitrate={bitrate}
                onChangeBitrate={setBitrate}
                mode={mode}
                onChangeMode={setMode}
                saveToHistory={saveToHistory}
                onChangeSaveToHistory={setSaveToHistory}
                config={config}
                backendOnline={health !== null}
                apiKeyConfigured={activeProviderConfigured}
                isGenerating={isGenerating}
                streamBytes={streamBytes}
                error={error}
                onDismissError={() => setError(null)}
                onGenerate={() => void handleGenerate()}
                onTestVoice={(voice) => void handleTestVoice(voice)}
                testingVoiceId={testingVoiceId}
                onOpenVoiceLibrary={(targetProvider) => {
                  setLibraryInitialTab(
                    targetProvider === 'freetts'
                      ? 'freetts'
                      : targetProvider === 'speechify'
                        ? 'speechify'
                        : 'fish'
                  );
                  navigateTab('voices');
                }}
              />
            )}

            {activeTab === 'voices' && (
              <VoiceLibrary
                initialCatalogTab={libraryInitialTab}
                selectedVoice={selectedVoice}
                customVoices={customVoices}
                onSelectForStudio={(voice, goToStudio) => {
                  if (voice.source === 'freetts' || voice.provider === 'freetts') {
                    setProvider('freetts');
                    setSelectedFreeTtsVoice(voice);
                  } else if (voice.source === 'speechify' || voice.provider === 'speechify') {
                    setProvider('speechify');
                    setSelectedSpeechifyVoice(voice);
                  } else {
                    setProvider('fish_audio');
                    setSelectedFishVoice(voice);
                  }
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
