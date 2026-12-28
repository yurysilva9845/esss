import {
  AlertTriangle,
  AudioLines,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Mic2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { HealthResponse, PublicConfig, TtsProvider } from '../types/voxai';

export type WorkspaceTab = 'studio' | 'voices' | 'history' | 'documentation';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  activeProvider: TtsProvider;
  historyCount: number;
  config: PublicConfig | null;
  health: HealthResponse | null;
  healthLoading: boolean;
  onRefreshHealth: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  activeProvider,
  historyCount,
  config,
  health,
  healthLoading,
  onRefreshHealth,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: {
    id: WorkspaceTab;
    label: string;
    icon: typeof AudioLines;
    count?: number;
  }[] = [
    { id: 'studio', label: 'Estúdio', icon: AudioLines },
    { id: 'voices', label: 'Biblioteca de Vozes', icon: Mic2 },
    { id: 'history', label: 'Histórico', icon: Clock, count: historyCount },
    { id: 'documentation', label: 'Documentação API', icon: BookOpen },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#10131A] border-r border-[#202533]">
      <div className="flex h-16 items-center justify-between px-6 border-b border-[#202533]">
        <span className="font-display text-lg font-bold tracking-tight text-[#F4F6FA] whitespace-nowrap shrink-0">
          VoxAI Studio
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar navegação"
          className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md text-[#94A0B8] hover:bg-[#191E2A] hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Navegação principal" className="flex-1 px-3 py-5 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#1A2030] text-[#F4F6FA]'
                  : 'text-[#94A0B8] hover:bg-[#161B26] hover:text-[#E2E8F5]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-[#4F7CFF]' : 'text-[#738099]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span className="font-mono text-xs tabular-nums text-[#7C88A0]">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-[#1C2130] px-3.5 space-y-2">
          <div className="text-[11px] font-medium text-[#6C7890]">Referência técnica</div>
          <div className="flex flex-col gap-1.5 text-xs">
            <a
              href="/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-between text-[#94A0B8] hover:text-white transition-colors py-1"
            >
              <span>Swagger UI (/docs)</span>
              <ExternalLink className="h-3 w-3 text-[#68758E]" />
            </a>
            <a
              href="/redoc"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-between text-[#94A0B8] hover:text-white transition-colors py-1"
            >
              <span>ReDoc (/redoc)</span>
              <ExternalLink className="h-3 w-3 text-[#68758E]" />
            </a>
            <a
              href="/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-between text-[#94A0B8] hover:text-white transition-colors py-1"
            >
              <span>OpenAPI JSON</span>
              <ExternalLink className="h-3 w-3 text-[#68758E]" />
            </a>
          </div>
        </div>
      </nav>

      <div className="border-t border-[#202533] px-5 py-5 space-y-4">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[#7C88A0]">Motor ativo</div>
          <div className="text-sm font-semibold text-[#F1F4F9]">
            {activeProvider === 'freetts'
              ? 'FreeTTS API — Vozes Neurais'
              : activeProvider === 'speechify'
                ? 'Speechify API — Simba'
                : (config?.modelDisplayName ?? 'Fish Audio — S3 Pro Free')}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#94A0B8]">
            <Globe className="h-3.5 w-3.5 shrink-0 text-[#4F7CFF]" />
            <span>
              {activeProvider === 'freetts'
                ? 'API externa · 2.489+ vozes + SRT'
                : activeProvider === 'speechify'
                  ? 'API externa · Simba 3.5 / 3.2 / 3.0'
                  : 'API externa · s3-pro-free'}
            </span>
          </div>
        </div>

        <div className="border-t border-[#1D2230] pt-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#7C88A0]">Serviço backend</span>
            <button
              type="button"
              onClick={onRefreshHealth}
              disabled={healthLoading}
              aria-label="Verificar status do backend"
              className="inline-flex items-center gap-1 text-xs text-[#8FA0BE] hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3 w-3 ${healthLoading ? 'animate-spin' : ''}`} />
              <span>Verificar</span>
            </button>
          </div>

          {health ? (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-[#C8D1E2]">
                <span className="text-[#94A0B8]">Fish Audio</span>
                {health.apiKeyConfigured ? (
                  <span className="inline-flex items-center gap-1 text-[#86EFAC]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />
                    Ativa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#FCD34D]">
                    <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
                    Sem chave
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 text-[#C8D1E2]">
                <span className="text-[#94A0B8]">FreeTTS API</span>
                {health.freettsApiKeyConfigured ? (
                  <span className="inline-flex items-center gap-1 text-[#86EFAC]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />
                    Ativa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#FCD34D]">
                    <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
                    Sem chave
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 text-[#C8D1E2]">
                <span className="text-[#94A0B8]">Speechify API</span>
                {health.speechifyApiKeyConfigured ? (
                  <span className="inline-flex items-center gap-1 text-[#86EFAC]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />
                    Ativa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#FCD34D]">
                    <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
                    Sem chave
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[#FCA5A5]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
              <span>Backend indisponível</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-[264px] lg:shrink-0">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
