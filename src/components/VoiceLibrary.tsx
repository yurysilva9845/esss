import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Heart,
  Info,
  Loader2,
  Mic2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { formatCompactNumber, searchVoices, VoxApiError } from '../services/api';
import type {
  CreateVoicePayload,
  LanguageOption,
  VoiceItem,
  VoiceSortOption,
  VoicesPagination,
} from '../types/voxai';

interface VoiceLibraryProps {
  selectedVoice: VoiceItem;
  customVoices: VoiceItem[];
  onSelectForStudio: (voice: VoiceItem, navigateToStudio?: boolean) => void;
  onTestVoiceWithSynth: (voice: VoiceItem) => void;
  testingVoiceId: string | null;
  onCreateCustomVoice: (payload: CreateVoicePayload) => Promise<void>;
  onDeleteCustomVoice: (id: string) => Promise<void>;
  isFormOpen: boolean;
  onToggleForm: (open: boolean) => void;
}

const INITIAL_FORM: CreateVoicePayload = {
  name: '',
  reference_id: '',
  language: 'Português (BR)',
  category: 'Narração',
  description: '',
};

const QUICK_TAGS = [
  'narration',
  'calm',
  'energetic',
  'deep',
  'soft',
  'professional',
  'storytelling',
  'gaming',
];

const SORT_OPTIONS: { value: VoiceSortOption; label: string }[] = [
  { value: 'task_count', label: 'Mais populares' },
  { value: 'score', label: 'Mais relevantes' },
  { value: 'like_count', label: 'Mais curtidas' },
  { value: 'created_at', label: 'Mais recentes' },
];

const GENDER_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'female', label: 'Feminino' },
  { value: 'male', label: 'Masculino' },
  { value: 'neutral', label: 'Neutro' },
];

const PAGE_SIZE_OPTIONS = [10, 20, 40, 60, 100];

const DEFAULT_LANGUAGES: LanguageOption[] = [
  { code: 'pt', name: 'Português', discovered: true },
  { code: 'en', name: 'Inglês', discovered: true },
  { code: 'es', name: 'Espanhol', discovered: true },
  { code: 'fr', name: 'Francês', discovered: true },
  { code: 'de', name: 'Alemão', discovered: true },
  { code: 'it', name: 'Italiano', discovered: true },
  { code: 'ru', name: 'Russo', discovered: true },
  { code: 'ja', name: 'Japonês', discovered: true },
  { code: 'zh', name: 'Chinês', discovered: true },
  { code: 'ko', name: 'Coreano', discovered: true },
];

function VoiceAvatar({ voice }: { voice: VoiceItem }) {
  const [failed, setFailed] = useState(false);

  if (voice.avatar && !failed) {
    return (
      <img
        src={voice.avatar}
        alt={voice.name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-11 w-11 rounded-lg object-cover border border-[#262D3D] shrink-0 bg-[#171B26]"
      />
    );
  }

  const initials = voice.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="h-11 w-11 rounded-lg bg-[#1A2030] border border-[#283042] flex items-center justify-center text-xs font-semibold text-[#8EB0FF] shrink-0">
      {initials || <Mic2 className="h-4 w-4" />}
    </div>
  );
}

export function VoiceLibrary({
  selectedVoice,
  customVoices,
  onSelectForStudio,
  onTestVoiceWithSynth,
  testingVoiceId,
  onCreateCustomVoice,
  onDeleteCustomVoice,
  isFormOpen,
  onToggleForm,
}: VoiceLibraryProps) {
  const [catalogMode, setCatalogMode] = useState<'fish' | 'custom'>('fish');

  // Filtros de busca remota
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [authorInput, setAuthorInput] = useState('');
  const [debouncedAuthor, setDebouncedAuthor] = useState('');
  const [language, setLanguage] = useState('');
  const [gender, setGender] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [debouncedTags, setDebouncedTags] = useState('');
  const [sortBy, setSortBy] = useState<VoiceSortOption>('task_count');
  const [pageSize, setPageSize] = useState<number>(20);

  // Resultados remotos + paginação
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [languages, setLanguages] = useState<LanguageOption[]>(DEFAULT_LANGUAGES);
  const [pagination, setPagination] = useState<VoicesPagination | null>(null);
  const [complementaryNotes, setComplementaryNotes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Player sob demanda de amostras de demonstração (nunca carrega automaticamente)
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingSampleId, setPlayingSampleId] = useState<string | null>(null);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [sampleErrorId, setSampleErrorId] = useState<string | null>(null);

  // Formulário de voz personalizada por reference_id
  const [form, setForm] = useState<CreateVoicePayload>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  // Debounce dos campos de texto (350ms) para evitar requisições redundantes
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedAuthor(authorInput.trim()), 350);
    return () => clearTimeout(timer);
  }, [authorInput]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedTags(tagsInput.trim()), 350);
    return () => clearTimeout(timer);
  }, [tagsInput]);

  // Limpa áudio de demonstração ao desmontar
  useEffect(() => {
    return () => {
      if (sampleAudioRef.current) {
        sampleAudioRef.current.pause();
        sampleAudioRef.current.src = '';
      }
    };
  }, []);

  const loadPage = useCallback(
    async (pageNumber: number, append: boolean) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setCatalogError(null);

      try {
        const res = await searchVoices(
          {
            search: debouncedSearch || undefined,
            language: language || undefined,
            gender: gender || undefined,
            tags: debouncedTags || undefined,
            author: debouncedAuthor || undefined,
            sort_by: sortBy,
            page: pageNumber,
            page_size: pageSize,
          },
          controller.signal
        );

        if (res.available_languages?.length) {
          setLanguages(res.available_languages);
        }
        setPagination(res.pagination);
        setComplementaryNotes(res.meta?.complementary_notes ?? []);

        if (append) {
          setVoices((prev) => {
            const seen = new Set(prev.map((v) => v.voice_id));
            const uniqueNew = res.items.filter((item) => !seen.has(item.voice_id));
            return [...prev, ...uniqueNew];
          });
        } else {
          setVoices(res.items);
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        const message =
          err instanceof VoxApiError
            ? err.message
            : 'Não foi possível consultar a biblioteca da Fish Audio.';
        setCatalogError(message);
        if (!append) {
          setVoices([]);
          setPagination(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [debouncedSearch, language, gender, debouncedTags, debouncedAuthor, sortBy, pageSize]
  );

  useEffect(() => {
    if (catalogMode === 'fish') {
      void loadPage(1, false);
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [catalogMode, loadPage]);

  const handleToggleSample = async (voice: VoiceItem) => {
    if (!voice.sample_audio_url) return;
    setSampleErrorId(null);

    if (!sampleAudioRef.current) {
      sampleAudioRef.current = new Audio();
      sampleAudioRef.current.preload = 'none';
    }
    const audio = sampleAudioRef.current;

    if (playingSampleId === voice.voice_id) {
      audio.pause();
      setPlayingSampleId(null);
      setLoadingSampleId(null);
      return;
    }

    audio.pause();
    setPlayingSampleId(null);
    setLoadingSampleId(voice.voice_id);

    audio.onended = () => {
      setPlayingSampleId(null);
      setLoadingSampleId(null);
    };
    audio.onerror = () => {
      setPlayingSampleId(null);
      setLoadingSampleId(null);
      setSampleErrorId(voice.voice_id);
    };

    try {
      // Carrega a amostra SOMENTE quando o usuário solicita reprodução
      audio.src = voice.sample_audio_url;
      await audio.play();
      setLoadingSampleId(null);
      setPlayingSampleId(voice.voice_id);
    } catch {
      setLoadingSampleId(null);
      setPlayingSampleId(null);
      setSampleErrorId(voice.voice_id);
    }
  };

  const handleToggleQuickTag = (tag: string) => {
    const current = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const exists = current.some((t) => t.toLowerCase() === tag.toLowerCase());
    const next = exists
      ? current.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : [...current, tag];
    setTagsInput(next.join(', '));
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setAuthorInput('');
    setLanguage('');
    setGender('');
    setTagsInput('');
    setSortBy('task_count');
    setPageSize(20);
  };

  const hasActiveFilters = Boolean(
    searchInput.trim() || authorInput.trim() || language || gender || tagsInput.trim() || sortBy !== 'task_count'
  );

  const handleCopy = async (voice: VoiceItem) => {
    try {
      await navigator.clipboard.writeText(voice.voice_id);
      setCopiedId(voice.voice_id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignora
    }
  };

  const handleSubmitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await onCreateCustomVoice(form);
      setForm(INITIAL_FORM);
      onToggleForm(false);
      setCatalogMode('custom');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível cadastrar a voz.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCustom = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteCustomVoice(id);
    } finally {
      setDeletingId(null);
    }
  };

  const activeTagsSet = new Set(
    tagsInput
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
  );

  const formatGenderLabel = (g: VoiceItem['gender']) => {
    if (g === 'female') return 'Feminina';
    if (g === 'male') return 'Masculina';
    if (g === 'neutral') return 'Neutra';
    return null;
  };

  return (
    <div className="space-y-6">
      {/* Formulário de cadastro manual de voz por reference_id */}
      {isFormOpen && (
        <section className="bg-[#12151D] border border-[#293246] rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#F4F6FA]">
                Cadastrar voz personalizada por ID
              </h2>
              <p className="mt-1 text-xs text-[#8B97AE]">
                Adicione um identificador real da Fish Audio aos seus favoritos locais para acesso rápido no estúdio.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                onToggleForm(false);
              }}
              aria-label="Fechar formulário"
              className="text-[#8B97AE] hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-[#EF4444]/35 bg-[#241318] px-4 py-3 flex items-center gap-2.5 text-xs text-[#FCA5A5]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-[#F87171]" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmitCustom} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="voice-name" className="block text-xs font-medium text-[#A4B0C6]">
                Nome da voz
              </label>
              <input
                id="voice-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Ex.: Locutor Institucional"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3.5 py-2 text-sm text-[#F4F6FA] placeholder:text-[#5C667D] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="voice-ref" className="block text-xs font-medium text-[#A4B0C6]">
                Identificador da voz (voice_id / reference_id)
              </label>
              <input
                id="voice-ref"
                type="text"
                required
                value={form.reference_id}
                onChange={(e) => setForm((prev) => ({ ...prev, reference_id: e.target.value }))}
                placeholder="Ex.: 933563129e564b19a115bedd57b7406a"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3.5 py-2 text-sm font-mono text-[#F4F6FA] placeholder:text-[#5C667D] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="voice-lang" className="block text-xs font-medium text-[#A4B0C6]">
                Idioma
              </label>
              <input
                id="voice-lang"
                type="text"
                required
                value={form.language}
                onChange={(e) => setForm((prev) => ({ ...prev, language: e.target.value }))}
                placeholder="Ex.: Português (BR)"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3.5 py-2 text-sm text-[#F4F6FA] placeholder:text-[#5C667D] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="voice-cat" className="block text-xs font-medium text-[#A4B0C6]">
                Categoria
              </label>
              <input
                id="voice-cat"
                type="text"
                required
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                placeholder="Ex.: Conversacional, Comercial, Narração"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3.5 py-2 text-sm text-[#F4F6FA] placeholder:text-[#5C667D] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label htmlFor="voice-desc" className="block text-xs font-medium text-[#A4B0C6]">
                Descrição
              </label>
              <textarea
                id="voice-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Descreva o timbre, ritmo e uso recomendado desta voz."
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3.5 py-2 text-sm text-[#F4F6FA] placeholder:text-[#5C667D] focus:outline-none focus:border-[#4F7CFF]"
              />
            </div>

            <div className="md:col-span-2 flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  onToggleForm(false);
                }}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[#94A0B8] hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-xs font-semibold text-white transition-colors disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Salvar voz</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Alternador Biblioteca Fish Audio vs Vozes Salvas Localmente */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Origem das vozes"
          className="inline-flex items-center p-1 rounded-lg bg-[#12151D] border border-[#222836]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={catalogMode === 'fish'}
            onClick={() => setCatalogMode('fish')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              catalogMode === 'fish'
                ? 'bg-[#22293A] text-white'
                : 'text-[#8B97AE] hover:text-white'
            }`}
          >
            Biblioteca Fish Audio
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={catalogMode === 'custom'}
            onClick={() => setCatalogMode('custom')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              catalogMode === 'custom'
                ? 'bg-[#22293A] text-white'
                : 'text-[#8B97AE] hover:text-white'
            }`}
          >
            Vozes Salvas ({customVoices.length})
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#8B97AE]">
          <span>
            Voz ativa no estúdio:{' '}
            <strong className="text-[#F1F4F9] font-medium">{selectedVoice.name}</strong>
          </span>
          {!isFormOpen && (
            <button
              type="button"
              onClick={() => onToggleForm(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181D29] border border-[#283042] text-xs font-medium text-[#DCE3F0] hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Cadastrar por ID</span>
            </button>
          )}
        </div>
      </div>

      {catalogMode === 'fish' ? (
        <>
          {/* Painel de pesquisa e filtros combináveis */}
          <section className="bg-[#12151D] border border-[#222836] rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {/* Busca principal (nome, descrição, tags, palavras-chave) */}
              <div className="relative md:col-span-2">
                <Search className="h-4 w-4 text-[#6F7C94] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Pesquisar por nome, descrição, estilo ou palavra-chave..."
                  className="w-full rounded-lg bg-[#171B26] border border-[#283042] pl-10 pr-4 py-2 text-sm text-[#F4F6FA] placeholder:text-[#636F87] focus:outline-none focus:border-[#4F7CFF]"
                />
              </div>

              {/* Idioma (dinâmico + principais idiomas) */}
              <div>
                <select
                  aria-label="Filtrar por idioma"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-sm text-[#F1F4F9] focus:outline-none focus:border-[#4F7CFF]"
                >
                  <option value="">Todos os idiomas</option>
                  {languages.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.name} ({lang.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Ordenação */}
              <div>
                <select
                  aria-label="Ordenar vozes"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as VoiceSortOption)}
                  className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3 py-2 text-sm text-[#F1F4F9] focus:outline-none focus:border-[#4F7CFF]"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Ordenar: {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Segunda linha: Gênero, Tags, Autor e Itens por página */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#171B26] border border-[#283042]">
                {GENDER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value || 'all'}
                    type="button"
                    onClick={() => setGender(opt.value)}
                    className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      gender === opt.value
                        ? 'bg-[#252D40] text-white'
                        : 'text-[#8B97AE] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Tags vocais (ex.: narration, calm, deep)"
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3.5 py-2 text-xs text-[#F4F6FA] placeholder:text-[#636F87] focus:outline-none focus:border-[#4F7CFF]"
              />

              <input
                type="text"
                value={authorInput}
                onChange={(e) => setAuthorInput(e.target.value)}
                placeholder="Filtrar por autor/criador..."
                className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-3.5 py-2 text-xs text-[#F4F6FA] placeholder:text-[#636F87] focus:outline-none focus:border-[#4F7CFF]"
              />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1">
                  <label htmlFor="voices-page-size" className="text-xs text-[#8B97AE] whitespace-nowrap">
                    Por página
                  </label>
                  <select
                    id="voices-page-size"
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="w-full rounded-lg bg-[#171B26] border border-[#283042] px-2.5 py-2 text-xs font-mono tabular-nums text-[#F1F4F9] focus:outline-none focus:border-[#4F7CFF]"
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs text-[#94A0B8] hover:text-white hover:bg-[#1B2130] transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Limpar</span>
                  </button>
                )}
              </div>
            </div>

            {/* Atalhos rápidos de tags vocais */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1D2331]">
              <span className="text-[11px] text-[#738099] mr-1">Características rápidas:</span>
              {QUICK_TAGS.map((tag) => {
                const active = activeTagsSet.has(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleToggleQuickTag(tag)}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#223154] text-[#C5D7FF] border border-[#4F7CFF]'
                        : 'bg-[#171B26] text-[#94A0B8] border border-[#242B3B] hover:text-white'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            {/* Nota transparente quando algum critério é complementar no backend */}
            {complementaryNotes.length > 0 && (
              <div className="flex items-start gap-2.5 pt-2 border-t border-[#1D2331] text-xs text-[#94A0B8]">
                <Info className="h-3.5 w-3.5 text-[#7AA0FF] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  {complementaryNotes.map((note) => (
                    <p key={note}>{note}</p>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Resumo de contagem real retornada pela API */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8B97AE] font-mono tabular-nums">
            <div className="flex items-center gap-2">
              {loading ? (
                <span className="inline-flex items-center gap-2 font-sans text-[#A4B0C6]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4F7CFF]" />
                  Consultando biblioteca Fish Audio...
                </span>
              ) : (
                <span>
                  Exibindo {voices.length} vozes
                  {pagination?.total !== null && pagination?.total !== undefined
                    ? ` · ${pagination.total.toLocaleString('pt-BR')}${pagination.total_is_exact ? '' : '+'} encontradas na consulta`
                    : ''}
                  {pagination ? ` · Página ${pagination.page}` : ''}
                </span>
              )}
            </div>
            {pagination?.window_limited && !pagination.has_more && voices.length > 0 && (
              <span className="font-sans text-[#7C88A0]">
                Combine idioma, tags ou palavras-chave para explorar mais vozes além desta janela.
              </span>
            )}
          </div>

          {/* Erro de busca */}
          {catalogError && (
            <div
              role="alert"
              className="rounded-xl border border-[#EF4444]/35 bg-[#241318] p-4 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 text-xs text-[#FCA5A5]">
                <AlertCircle className="h-4 w-4 text-[#F87171] shrink-0" />
                <span>{catalogError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadPage(1, false)}
                className="px-3 py-1.5 rounded-lg bg-[#341A21] text-xs font-medium text-[#FECACA] hover:bg-[#47232C] transition-colors whitespace-nowrap"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {/* Skeleton durante carregamento inicial */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-[#12151D] border border-[#222836] rounded-xl p-5 space-y-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-lg bg-[#1A202E]" />
                    <div className="space-y-2 flex-1">
                      <div className="h-4 w-1/2 rounded bg-[#1C2232]" />
                      <div className="h-3 w-1/3 rounded bg-[#181D2B]" />
                    </div>
                  </div>
                  <div className="h-10 w-full rounded bg-[#171C29]" />
                  <div className="h-8 w-2/3 rounded bg-[#1A202E]" />
                </div>
              ))}
            </div>
          ) : voices.length === 0 && !catalogError ? (
            <div className="bg-[#12151D] border border-[#222836] rounded-xl p-12 text-center space-y-3">
              <h3 className="text-sm font-semibold text-[#F4F6FA]">
                Nenhuma voz encontrada com estes filtros
              </h3>
              <p className="text-xs text-[#8B97AE] max-w-md mx-auto">
                Tente remover algumas tags, alterar o idioma ou pesquisar por termos mais amplos.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B2130] text-xs font-medium text-[#E2E8F5] hover:bg-[#242C40] transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restaurar filtros</span>
              </button>
            </div>
          ) : (
            <>
              {/* Grade de cards das vozes Fish Audio */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {voices.map((voice) => {
                  const isSelected = voice.voice_id === selectedVoice.voice_id;
                  const isPlayingSample = playingSampleId === voice.voice_id;
                  const isLoadingSample = loadingSampleId === voice.voice_id;
                  const genderLabel = formatGenderLabel(voice.gender);

                  return (
                    <article
                      key={voice.voice_id}
                      className={`bg-[#12151D] border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                        isSelected ? 'border-[#4F7CFF]' : 'border-[#222836]'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <VoiceAvatar voice={voice} />
                            <div className="min-w-0">
                              <h3 className="text-sm sm:text-base font-semibold text-[#F4F6FA] truncate">
                                {voice.name}
                              </h3>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#8B97AE]">
                                <span>{voice.language}</span>
                                {genderLabel && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{genderLabel}</span>
                                  </>
                                )}
                                {voice.author?.name && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                                      <User className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{voice.author.name}</span>
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {isSelected && (
                            <span className="text-xs font-medium text-[#7AA0FF] whitespace-nowrap shrink-0">
                              Selecionada
                            </span>
                          )}
                        </div>

                        {voice.description && (
                          <p className="text-xs leading-relaxed text-[#9DA8BE] line-clamp-2">
                            {voice.description}
                          </p>
                        )}

                        {/* Tags em texto limpo separado por ponto (zero clutter de pílulas) */}
                        {voice.tags.length > 0 && (
                          <div className="text-xs text-[#7C8AA3] truncate">
                            {voice.tags.slice(0, 6).join(' · ')}
                          </div>
                        )}

                        {/* Métricas reais + voice_id */}
                        <div className="pt-2.5 border-t border-[#1D2331] flex flex-wrap items-center justify-between gap-2 text-xs text-[#8B97AE] font-mono tabular-nums">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-1" title="Curtidas">
                              <Heart className="h-3.5 w-3.5 text-[#7C88A0]" />
                              {formatCompactNumber(voice.like_count)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1" title="Usos na Fish Audio">
                              <Volume2 className="h-3.5 w-3.5 text-[#7C88A0]" />
                              {formatCompactNumber(voice.task_count)} usos
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCopy(voice)}
                            title={`Copiar ID: ${voice.voice_id}`}
                            className="inline-flex items-center gap-1 text-[11px] text-[#7C88A0] hover:text-white transition-colors"
                          >
                            <span>{voice.voice_id.slice(0, 10)}…</span>
                            {copiedId === voice.voice_id ? (
                              <Check className="h-3 w-3 text-[#22C55E]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>

                        {sampleErrorId === voice.voice_id && (
                          <p className="text-[11px] text-[#FCA5A5]">
                            Não foi possível carregar a amostra de demonstração desta voz.
                          </p>
                        )}
                      </div>

                      {/* Ações do card */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#1D2331]">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectForStudio(voice, true)}
                            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-[#222B40] text-white'
                                : 'bg-[#4F7CFF] hover:bg-[#3F6DF5] text-white'
                            }`}
                          >
                            {isSelected ? 'Usar no Estúdio' : 'Selecionar voz'}
                          </button>

                          {voice.sample_audio_url ? (
                            <button
                              type="button"
                              onClick={() => void handleToggleSample(voice)}
                              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                                isPlayingSample
                                  ? 'bg-[#1D2740] border-[#4F7CFF] text-white'
                                  : 'bg-[#181D29] border-[#283042] text-[#DCE3F0] hover:border-[#4F7CFF] hover:text-white'
                              }`}
                            >
                              {isLoadingSample ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : isPlayingSample ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                              <span>{isPlayingSample ? 'Pausar amostra' : 'Ouvir amostra'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onTestVoiceWithSynth(voice)}
                              disabled={testingVoiceId !== null}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181D29] border border-[#283042] text-xs font-medium text-[#DCE3F0] hover:border-[#4F7CFF] hover:text-white transition-colors disabled:opacity-45 whitespace-nowrap"
                            >
                              {testingVoiceId === voice.voice_id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                              <span>Testar síntese</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Paginação real: botão Carregar mais */}
              {pagination?.has_more && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadPage((pagination?.page ?? 1) + 1, true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#181D29] border border-[#2B3347] hover:border-[#4F7CFF] text-sm font-medium text-[#F1F4F9] transition-colors disabled:opacity-50"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Carregando página {(pagination?.page ?? 1) + 1}...</span>
                      </>
                    ) : (
                      <span>Carregar mais vozes</span>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        /* Aba de vozes salvas localmente (Sarah + cadastradas por ID) */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {customVoices.map((voice) => {
            const isSelected = voice.voice_id === selectedVoice.voice_id;
            const isTesting = testingVoiceId === voice.voice_id;
            return (
              <article
                key={voice.id}
                className={`bg-[#12151D] border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                  isSelected ? 'border-[#4F7CFF]' : 'border-[#222836]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-[#F4F6FA] truncate">
                        {voice.name}
                      </h3>
                      <div className="mt-0.5 text-xs text-[#8B97AE]">
                        {voice.language} · {voice.category}
                        {voice.isDefault ? ' · Padrão oficial' : ''}
                      </div>
                    </div>
                    {isSelected && (
                      <span className="text-xs font-medium text-[#7AA0FF] whitespace-nowrap">
                        Selecionada
                      </span>
                    )}
                  </div>

                  <p className="text-xs leading-relaxed text-[#9DA8BE]">{voice.description}</p>

                  <div className="pt-2 flex items-center justify-between gap-2 border-t border-[#1D2331]">
                    <code className="font-mono text-xs text-[#C6D1E6] break-all">
                      {voice.voice_id}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(voice)}
                      aria-label={`Copiar ID da voz ${voice.name}`}
                      className="p-1.5 rounded text-[#8B97AE] hover:text-white hover:bg-[#1B2130]"
                    >
                      {copiedId === voice.voice_id ? (
                        <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1D2331]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectForStudio(voice, true)}
                      className="px-3.5 py-2 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-xs font-medium text-white transition-colors"
                    >
                      Usar no Estúdio
                    </button>
                    <button
                      type="button"
                      onClick={() => onTestVoiceWithSynth(voice)}
                      disabled={testingVoiceId !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181D29] border border-[#283042] text-xs font-medium text-[#DCE3F0] hover:border-[#4F7CFF] transition-colors disabled:opacity-45"
                    >
                      {isTesting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      <span>Testar síntese</span>
                    </button>
                  </div>

                  {!voice.isDefault && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCustom(voice.id)}
                      disabled={deletingId === voice.id}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs text-[#94A0B8] hover:text-[#FCA5A5] hover:bg-[#241318]"
                    >
                      {deletingId === voice.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
