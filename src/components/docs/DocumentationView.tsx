import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Loader2, Search } from 'lucide-react';
import { fetchAvailableLanguages } from '../../services/api';
import type { LanguageOption, PublicConfig } from '../../types/voxai';
import { ApiPlayground } from './ApiPlayground';
import { CodeBlock } from './CodeBlock';

interface DocumentationViewProps {
  config: PublicConfig | null;
}

interface DocSection {
  id: string;
  title: string;
  keywords: string;
}

const DOC_SECTIONS: DocSection[] = [
  { id: 'introducao', title: '1. Introdução', keywords: 'visao geral base url modelo s3-pro-free sem autenticacao' },
  { id: 'busca-vozes', title: '2. Busca de vozes', keywords: 'get api voices search language page page_size gender tags sort_by paginacao' },
  { id: 'geracao-voz', title: '3. Geração de voz', keywords: 'post api synthesize text voice_id mp3 streaming limite caracteres' },
  { id: 'download-mp3', title: '4. Download de áudio MP3', keywords: 'blob fetch python requests curl powershell baixar mp3' },
  { id: 'amostras', title: '5. Reprodução de amostras', keywords: 'sample_audio_url html audio preview demonstracao' },
  { id: 'idiomas', title: '6. Idiomas disponíveis', keywords: 'pt en es fr de it ru ja zh ko idiomas filtro dinamico' },
  { id: 'endpoints-http', title: '7. Endpoints e códigos HTTP', keywords: '200 400 404 422 429 500 502 504 tabela erros' },
  { id: 'exemplos-praticos', title: '8. Exemplos práticos', keywords: 'html react javascript python php nodejs integracao' },
  { id: 'experimentar', title: '9. Experimentar API', keywords: 'testador interativo playground testar endpoint' },
];

type DownloadLang = 'javascript' | 'python' | 'curl' | 'powershell';
type IntegrationLang = 'html' | 'react' | 'javascript' | 'python' | 'php' | 'nodejs';

export function DocumentationView({ config }: DocumentationViewProps) {
  const [docSearch, setDocSearch] = useState('');
  const [downloadTab, setDownloadTab] = useState<DownloadLang>('javascript');
  const [integrationTab, setIntegrationTab] = useState<IntegrationLang>('javascript');
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [loadingLangs, setLoadingLangs] = useState(true);

  const baseUrl =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const apiVersion = config?.version ?? '2.0.0';
  const maxChars = config?.maxTextLength ?? 5000;

  useEffect(() => {
    let active = true;
    fetchAvailableLanguages()
      .then((res) => {
        if (active) setLanguages(res.languages);
      })
      .catch(() => {
        // mantém vazio caso o servidor não responda
      })
      .finally(() => {
        if (active) setLoadingLangs(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleSections = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return DOC_SECTIONS;
    return DOC_SECTIONS.filter(
      (sec) => sec.title.toLowerCase().includes(q) || sec.keywords.includes(q)
    );
  }, [docSearch]);

  const isSectionVisible = (id: string) => visibleSections.some((s) => s.id === id);

  const voiceResponseExample = `{
  "items": [
    {
      "id": "5661bf8cb97740fcb10d2f756abf7779",
      "voice_id": "5661bf8cb97740fcb10d2f756abf7779",
      "reference_id": "5661bf8cb97740fcb10d2f756abf7779",
      "name": "Isabela",
      "description": "A young female voice speaking Brazilian Portuguese.",
      "avatar": "https://public-platform.r2.fish.audio/coverimage/5661bf8cb97740fcb10d2f756abf7779",
      "languages": ["pt"],
      "gender": "female",
      "tags": ["female", "young", "soft", "Brazilian", "Portuguese"],
      "author": {
        "id": "author_id",
        "name": "Criador",
        "avatar": "https://public-platform.r2.fish.audio/avatars/author_id"
      },
      "like_count": 1420,
      "task_count": 98500,
      "sample_audio_url": "https://platform.r2.fish.audio/task/exemplo.mp3",
      "sample_text": "Olá, esta é uma demonstração da voz.",
      "source": "fish_audio"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "returned": 20,
    "total": 1000,
    "total_is_exact": false,
    "has_more": true
  }
}`;

  const downloadExamples: Record<DownloadLang, { title: string; lang: string; code: string }> = {
    javascript: {
      title: 'JavaScript (Fetch + Blob + Download MP3)',
      lang: 'javascript',
      code: `async function gerarEBaixarMp3(texto, voiceId) {
  const response = await fetch('${baseUrl}/api/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: texto,
      voice_id: voiceId
    })
  });

  if (!response.ok) {
    const erro = await response.json();
    throw new Error(erro.error || 'Falha ao gerar áudio');
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = 'voxai-audio.mp3';
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

gerarEBaixarMp3('Olá! Esta é uma demonstração da API.', '933563129e564b19a115bedd57b7406a');`,
    },
    python: {
      title: 'Python (requests)',
      lang: 'python',
      code: `import requests

url = "${baseUrl}/api/synthesize"
payload = {
    "text": "Olá! Esta é uma demonstração da API.",
    "voice_id": "933563129e564b19a115bedd57b7406a"
}

response = requests.post(url, json=payload, timeout=60)
response.raise_for_status()

with open("voxai-audio.mp3", "wb") as arquivo:
    arquivo.write(response.content)

print("Áudio salvo com sucesso em voxai-audio.mp3")`,
    },
    curl: {
      title: 'cURL',
      lang: 'bash',
      code: `curl -X POST "${baseUrl}/api/synthesize" \\
  -H "Content-Type: application/json" \\
  -d '{
    "text": "Olá! Esta é uma demonstração da API.",
    "voice_id": "933563129e564b19a115bedd57b7406a"
  }' \\
  --output voxai-audio.mp3`,
    },
    powershell: {
      title: 'PowerShell',
      lang: 'powershell',
      code: `$body = @{
  text = "Olá! Esta é uma demonstração da API."
  voice_id = "933563129e564b19a115bedd57b7406a"
} | ConvertTo-Json

Invoke-WebRequest \`
  -Uri "${baseUrl}/api/synthesize" \`
  -Method Post \`
  -ContentType "application/json; charset=utf-8" \`
  -Body $body \`
  -OutFile "voxai-audio.mp3"`,
    },
  };

  const integrationExamples: Record<IntegrationLang, { title: string; lang: string; code: string }> = {
    html: {
      title: 'Site HTML completo',
      lang: 'html',
      code: `<!doctype html>
<html lang="pt-BR">
  <body>
    <textarea id="texto" rows="4">Olá! Áudio gerado via VoxAI Studio API.</textarea>
    <button id="gerar">Gerar e Ouvir</button>
    <audio id="player" controls></audio>

    <script>
      document.getElementById('gerar').addEventListener('click', async () => {
        const text = document.getElementById('texto').value;
        const res = await fetch('${baseUrl}/api/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voice_id: '933563129e564b19a115bedd57b7406a'
          })
        });
        if (!res.ok) return console.error(await res.json());
        const blob = await res.blob();
        document.getElementById('player').src = URL.createObjectURL(blob);
      });
    </script>
  </body>
</html>`,
    },
    react: {
      title: 'Componente React',
      lang: 'typescript',
      code: `import { useState } from 'react';

export function GeradorVoz() {
  const [texto, setTexto] = useState('Olá! Testando a VoxAI Studio API em React.');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function sintetizar() {
    setCarregando(true);
    try {
      const res = await fetch('${baseUrl}/api/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: texto,
          voice_id: '933563129e564b19a115bedd57b7406a'
        })
      });
      if (!res.ok) throw new Error('Falha ao gerar áudio');
      const blob = await res.blob();
      setAudioUrl(URL.createObjectURL(blob));
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} />
      <button onClick={sintetizar} disabled={carregando}>
        {carregando ? 'Gerando...' : 'Gerar MP3'}
      </button>
      {audioUrl && <audio controls src={audioUrl} />}
    </div>
  );
}`,
    },
    javascript: {
      title: 'JavaScript (Buscar vozes + gerar áudio)',
      lang: 'javascript',
      code: `// 1. Buscar vozes em português ordenadas por popularidade
const busca = await fetch('${baseUrl}/api/voices?language=pt&sort_by=task_count&page=1&page_size=10');
const { items } = await busca.json();
const vozEscolhida = items[0];

// 2. Sintetizar áudio usando o voice_id retornado
const sintese = await fetch('${baseUrl}/api/synthesize', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    text: 'Olá! Voz escolhida dinamicamente pela API.',
    voice_id: vozEscolhida.voice_id
  })
});

const mp3Blob = await sintese.blob();
const audio = new Audio(URL.createObjectURL(mp3Blob));
audio.play();`,
    },
    python: {
      title: 'Python (Pesquisar vozes + salvar MP3)',
      lang: 'python',
      code: `import requests

BASE = "${baseUrl}"

# Buscar vozes em português
voices_resp = requests.get(
    f"{BASE}/api/voices",
    params={"language": "pt", "sort_by": "task_count", "page": 1, "page_size": 5},
    timeout=30,
)
voices_resp.raise_for_status()
voices = voices_resp.json()["items"]
voice_id = voices[0]["voice_id"]

# Gerar áudio MP3
audio_resp = requests.post(
    f"{BASE}/api/synthesize",
    json={"text": "Olá! Áudio sintetizado em Python.", "voice_id": voice_id},
    timeout=60,
)
audio_resp.raise_for_status()

with open("saida.mp3", "wb") as f:
    f.write(audio_resp.content)`,
    },
    php: {
      title: 'PHP (cURL)',
      lang: 'php',
      code: `<?php
$payload = json_encode([
    'text' => 'Olá! Integração em PHP com a VoxAI Studio API.',
    'voice_id' => '933563129e564b19a115bedd57b7406a',
]);

$ch = curl_init('${baseUrl}/api/synthesize');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
    CURLOPT_POSTFIELDS => $payload,
    CURLOPT_TIMEOUT => 60,
]);

$audioBytes = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($httpCode === 200 && $audioBytes !== false) {
    file_put_contents('voxai-audio.mp3', $audioBytes);
    echo "Arquivo MP3 salvo com sucesso.";
}`,
    },
    nodejs: {
      title: 'Node.js (fetch nativo + fs)',
      lang: 'javascript',
      code: `import fs from 'node:fs/promises';

const response = await fetch('${baseUrl}/api/synthesize', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    text: 'Olá! Exemplo em Node.js salvando áudio MP3.',
    voice_id: '933563129e564b19a115bedd57b7406a',
  }),
});

if (!response.ok) {
  console.error(await response.json());
  process.exit(1);
}

const buffer = Buffer.from(await response.arrayBuffer());
await fs.writeFile('voxai-audio.mp3', buffer);
console.log('Salvo em voxai-audio.mp3:', buffer.byteLength, 'bytes');`,
    },
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[240px_minmax(0,1fr)] gap-8 items-start">
      {/* Índice lateral da documentação + pesquisa interna */}
      <aside className="xl:sticky xl:top-6 bg-[#12151D] border border-[#222836] rounded-xl p-4 space-y-4">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-[#6F7C94] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={docSearch}
            onChange={(e) => setDocSearch(e.target.value)}
            placeholder="Pesquisar na documentação..."
            className="w-full rounded-lg bg-[#171B26] border border-[#283042] pl-8 pr-3 py-1.5 text-xs text-[#F4F6FA] placeholder:text-[#636F87] focus:outline-none focus:border-[#4F7CFF]"
          />
        </div>

        <nav aria-label="Índice da documentação" className="space-y-1">
          {visibleSections.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className="block px-2.5 py-1.5 rounded-md text-xs text-[#94A0B8] hover:text-white hover:bg-[#191F2D] transition-colors"
            >
              {sec.title}
            </a>
          ))}
          {visibleSections.length === 0 && (
            <p className="px-2.5 py-2 text-xs text-[#738099]">Nenhuma seção encontrada.</p>
          )}
        </nav>

        <div className="pt-3 border-t border-[#1D2331] space-y-1.5 text-xs">
          <div className="text-[11px] text-[#6F7C94] px-2">Especificações</div>
          <a
            href="/docs"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-2 py-1 rounded text-[#94A0B8] hover:text-white hover:bg-[#191F2D]"
          >
            <span>Swagger UI (/docs)</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="/redoc"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-2 py-1 rounded text-[#94A0B8] hover:text-white hover:bg-[#191F2D]"
          >
            <span>ReDoc (/redoc)</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="/openapi.json"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-2 py-1 rounded text-[#94A0B8] hover:text-white hover:bg-[#191F2D]"
          >
            <span>OpenAPI JSON</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </aside>

      {/* Conteúdo principal da documentação */}
      <div className="space-y-10 min-w-0">
        {/* 1. Introdução */}
        {isSectionVisible('introducao') && (
          <section id="introducao" className="scroll-mt-6 space-y-5">
            <div className="space-y-2">
              <div className="text-xs text-[#8B97AE] font-mono">
                VoxAI Studio API · Versão {apiVersion} · Acesso público sem token
              </div>
              <h2 className="text-2xl font-bold text-[#F4F6FA] tracking-tight">
                Documentação Pública da VoxAI Studio API
              </h2>
              <p className="text-sm leading-relaxed text-[#A4B0C6] max-w-3xl">
                API REST para descoberta, filtragem e paginação de vozes da biblioteca Fish Audio e síntese de áudio MP3 natural utilizando exclusivamente o modelo gratuito{' '}
                <code className="font-mono text-[#8EB0FF]">s3-pro-free</code>. Todos os endpoints públicos podem ser consumidos diretamente sem login, token ou autenticação por parte do cliente.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-y border-[#202634] py-4 text-xs">
              <div>
                <div className="text-[#738099]">URL Base</div>
                <div className="mt-1 font-mono text-[#F1F4F9] break-all">{baseUrl}</div>
              </div>
              <div>
                <div className="text-[#738099]">Provedor de síntese</div>
                <div className="mt-1 font-medium text-[#F1F4F9]">Fish Audio</div>
              </div>
              <div>
                <div className="text-[#738099]">Modelo ativo</div>
                <div className="mt-1 font-mono text-[#8EB0FF]">s3-pro-free</div>
              </div>
              <div>
                <div className="text-[#738099]">Autenticação pública</div>
                <div className="mt-1 font-medium text-[#4ADE80]">Não exigida</div>
              </div>
            </div>
          </section>
        )}

        {/* 2. Busca de vozes */}
        {isSectionVisible('busca-vozes') && (
          <section id="busca-vozes" className="scroll-mt-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">2. Busca de vozes</h2>
              <p className="text-sm text-[#9DA8BE]">
                O endpoint <code className="font-mono text-[#4ADE80]">GET /api/voices</code> consulta a biblioteca real da Fish Audio com suporte a combinações de filtros, ordenação, cache no servidor e paginação.
              </p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#222836]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12151D] border-b border-[#222836] text-[#8B97AE]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Parâmetro</th>
                    <th className="py-3 px-4 font-medium">Tipo</th>
                    <th className="py-3 px-4 font-medium">Descrição</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2230] text-[#CBD5E8]">
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">search</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Pesquisa por nome, descrição, estilo ou palavra-chave.</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">language</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Filtra por código de idioma ISO (ex.: pt, en, es, ja, zh).</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">page</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">integer</td>
                    <td className="py-3 px-4">Número da página para paginação (padrão: 1).</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">page_size</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">integer</td>
                    <td className="py-3 px-4">Quantidade de resultados por página (1 a 100; padrão: 20).</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">gender</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Filtro de sexo / gênero vocal: female, male ou neutral.</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">age</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Filtro de faixa etária vocal: young (jovem), middle-aged (adulto) ou old (maduro).</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">style</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Filtro de estilo vocal (ex.: narration, advertisement, conversational, storytelling, gaming, calm, energetic, deep, soft).</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">tags</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Características vocais separadas por vírgula (ex.: narration,calm).</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">author</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Filtro complementar pelo nome do criador nos resultados retornados.</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">has_sample</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">boolean</td>
                    <td className="py-3 px-4">Quando true, retorna apenas vozes que possuem áudio de demonstração.</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">sort_by</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">
                      Ordenação: task_count (mais populares), score (mais relevantes), created_at (mais recentes) ou like_count (complementar por curtidas).
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <CodeBlock
              title="Exemplos de consultas em GET /api/voices"
              language="bash"
              code={`# Listar vozes disponíveis (padrão 20 por página)
curl "${baseUrl}/api/voices"

# Buscar vozes em português
curl "${baseUrl}/api/voices?language=pt"

# Buscar vozes em inglês
curl "${baseUrl}/api/voices?language=en"

# Buscar por nome
curl "${baseUrl}/api/voices?search=Isabela"

# Buscar por palavra-chave
curl "${baseUrl}/api/voices?search=narration"

# Filtrar por idioma e tags simultaneamente
curl "${baseUrl}/api/voices?language=pt&gender=female&tags=calm,narration"

# Carregar mais vozes (próxima página mantendo filtros)
curl "${baseUrl}/api/voices?language=pt&page=2&page_size=20"

# Ordenar por popularidade (mais usadas)
curl "${baseUrl}/api/voices?sort_by=task_count&page_size=20"`}
            />

            <CodeBlock
              title="Exemplo de resposta JSON real"
              language="json"
              code={voiceResponseExample}
            />
          </section>
        )}

        {/* 3. Geração de voz */}
        {isSectionVisible('geracao-voz') && (
          <section id="geracao-voz" className="scroll-mt-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">3. Geração de voz</h2>
              <p className="text-sm text-[#9DA8BE]">
                O endpoint <code className="font-mono text-[#FCD34D]">POST /api/synthesize</code> converte texto em áudio MP3 utilizando o modelo gratuito{' '}
                <code className="font-mono text-[#8EB0FF]">s3-pro-free</code>. Para entrega incremental de bytes, também está disponível{' '}
                <code className="font-mono text-[#FCD34D]">POST /api/synthesize/stream</code>.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-[#12151D] border border-[#222836] rounded-xl p-5">
              <div className="space-y-2">
                <div className="font-semibold text-[#F1F4F9]">Campos aceitos</div>
                <ul className="space-y-1.5 text-[#9DA8BE]">
                  <li>
                    <code className="font-mono text-[#8EB0FF]">text</code> (obrigatório): texto a sintetizar, incluindo tags opcionais como <code className="font-mono">[excited]</code>, <code className="font-mono">[whispering]</code>, <code className="font-mono">[break]</code>.
                  </li>
                  <li>
                    <code className="font-mono text-[#8EB0FF]">voice_id</code>: identificador real da voz obtido em <code className="font-mono">GET /api/voices</code>.
                  </li>
                  <li>
                    <code className="font-mono text-[#8EB0FF]">speed</code> (opcional): velocidade entre 0.5 e 2.0 (padrão: 1.0).
                  </li>
                  <li>
                    <code className="font-mono text-[#8EB0FF]">mp3_bitrate</code> (opcional): 64, 128 ou 192 kbps (padrão: 128).
                  </li>
                </ul>
              </div>
              <div className="space-y-2">
                <div className="font-semibold text-[#F1F4F9]">Especificações técnicas</div>
                <ul className="space-y-1.5 text-[#9DA8BE]">
                  <li>Conteúdo enviado: <code className="font-mono">application/json</code></li>
                  <li>Conteúdo retornado: <code className="font-mono">audio/mpeg</code> (binário MP3)</li>
                  <li>Limite de texto: até <span className="font-mono tabular-nums">{maxChars.toLocaleString('pt-BR')}</span> caracteres</li>
                  <li>Processamento: variável conforme tamanho do texto (timeout padrão de 60s)</li>
                  <li>Erros sempre retornam JSON estruturado — nunca como arquivo MP3</li>
                </ul>
              </div>
            </div>

            <CodeBlock
              title="Exemplo de corpo JSON — POST /api/synthesize"
              language="json"
              code={`{
  "text": "Olá! Esta é uma demonstração da API.",
  "voice_id": "933563129e564b19a115bedd57b7406a"
}`}
            />
          </section>
        )}

        {/* 4. Download de áudio */}
        {isSectionVisible('download-mp3') && (
          <section id="download-mp3" className="scroll-mt-6 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">4. Download de áudio MP3</h2>
              <p className="text-sm text-[#9DA8BE]">
                Como a resposta de sucesso entrega os bytes diretos do MP3, basta salvar o corpo binário em arquivo ou criar um Blob no navegador.
              </p>
            </div>

            <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#12151D] border border-[#222836] w-fit">
              {(
                [
                  ['javascript', 'JavaScript Fetch'],
                  ['python', 'Python Requests'],
                  ['curl', 'cURL'],
                  ['powershell', 'PowerShell'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDownloadTab(id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    downloadTab === id
                      ? 'bg-[#22293A] text-white'
                      : 'text-[#8B97AE] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <CodeBlock
              title={downloadExamples[downloadTab].title}
              language={downloadExamples[downloadTab].lang}
              code={downloadExamples[downloadTab].code}
            />
          </section>
        )}

        {/* 5. Reprodução de amostras */}
        {isSectionVisible('amostras') && (
          <section id="amostras" className="scroll-mt-6 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">5. Reprodução de amostras</h2>
              <p className="text-sm text-[#9DA8BE]">
                Cada item retornado por <code className="font-mono">GET /api/voices</code> expõe o campo{' '}
                <code className="font-mono text-[#8EB0FF]">sample_audio_url</code> (e a lista completa em{' '}
                <code className="font-mono text-[#8EB0FF]">samples</code>) quando a voz possuir áudio de demonstração. Carregue a amostra apenas sob demanda ao clicar em reproduzir.
              </p>
            </div>

            <CodeBlock
              title="Reproduzir amostra sob demanda com HTML5 Audio"
              language="javascript"
              code={`const player = new Audio();
player.preload = 'none';

async function ouvirAmostraPorIdioma(codigoIdioma = 'pt') {
  const res = await fetch(\`${baseUrl}/api/voices?language=\${codigoIdioma}&page_size=5\`);
  const { items } = await res.json();

  const vozComAmostra = items.find((voz) => Boolean(voz.sample_audio_url));
  if (!vozComAmostra) {
    console.log('Nenhuma amostra disponível nesta página.');
    return;
  }

  player.src = vozComAmostra.sample_audio_url;
  await player.play();
}`}
            />
          </section>
        )}

        {/* 6. Idiomas disponíveis */}
        {isSectionVisible('idiomas') && (
          <section id="idiomas" className="scroll-mt-6 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">6. Idiomas disponíveis</h2>
              <p className="text-sm text-[#9DA8BE]">
                Lista obtida dinamicamente de <code className="font-mono text-[#4ADE80]">GET /api/voices/languages</code> a partir dos resultados reais da biblioteca Fish Audio.
              </p>
            </div>

            {loadingLangs ? (
              <div className="flex items-center gap-2 text-xs text-[#8B97AE] py-4">
                <Loader2 className="h-4 w-4 animate-spin text-[#4F7CFF]" />
                <span>Carregando idiomas descobertos na API...</span>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#222836]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#12151D] border-b border-[#222836] text-[#8B97AE]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Idioma</th>
                      <th className="py-2.5 px-4 font-medium">Código</th>
                      <th className="py-2.5 px-4 font-medium">Exemplo de filtro</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1D2230] text-[#CBD5E8]">
                    {languages.map((lang) => (
                      <tr key={lang.code}>
                        <td className="py-2.5 px-4 font-medium text-[#F1F4F9]">{lang.name}</td>
                        <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">{lang.code}</td>
                        <td className="py-2.5 px-4 font-mono text-[#94A0B8]">
                          GET /api/voices?language={lang.code}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <CodeBlock
              title="Exemplos de consultas combinadas por idioma"
              language="bash"
              code={`curl "${baseUrl}/api/voices?language=pt&sort_by=task_count"
curl "${baseUrl}/api/voices?language=en&gender=female&tags=narration"
curl "${baseUrl}/api/voices?language=es&page=1&page_size=20"
curl "${baseUrl}/api/voices?language=ja&sort_by=score"`}
            />
          </section>
        )}

        {/* 7. Endpoints e códigos HTTP */}
        {isSectionVisible('endpoints-http') && (
          <section id="endpoints-http" className="scroll-mt-6 space-y-5">
            <h2 className="text-xl font-semibold text-[#F4F6FA]">7. Endpoints públicos e códigos HTTP</h2>

            <div className="overflow-x-auto rounded-xl border border-[#222836]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12151D] border-b border-[#222836] text-[#8B97AE]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Método</th>
                    <th className="py-3 px-4 font-medium">Endpoint</th>
                    <th className="py-3 px-4 font-medium">Finalidade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2230] text-[#CBD5E8]">
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#4ADE80]">GET</td>
                    <td className="py-2.5 px-4 font-mono">/api/voices</td>
                    <td className="py-2.5 px-4">Busca paginada e filtrada na biblioteca da Fish Audio</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#4ADE80]">GET</td>
                    <td className="py-2.5 px-4 font-mono">/api/voices/languages</td>
                    <td className="py-2.5 px-4">Lista dinâmica de idiomas encontrados na biblioteca</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#FCD34D]">POST</td>
                    <td className="py-2.5 px-4 font-mono">/api/synthesize</td>
                    <td className="py-2.5 px-4">Gera e retorna áudio MP3 binário com s3-pro-free</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#FCD34D]">POST</td>
                    <td className="py-2.5 px-4 font-mono">/api/synthesize/stream</td>
                    <td className="py-2.5 px-4">Transmite blocos de áudio MP3 em streaming</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#4ADE80]">GET</td>
                    <td className="py-2.5 px-4 font-mono">/api/health</td>
                    <td className="py-2.5 px-4">Verifica disponibilidade do backend e modelo ativo</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#4ADE80]">GET</td>
                    <td className="py-2.5 px-4 font-mono">/api/config</td>
                    <td className="py-2.5 px-4">Retorna formatos, limites e configurações públicas</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#4ADE80]">GET</td>
                    <td className="py-2.5 px-4 font-mono">/openapi.json</td>
                    <td className="py-2.5 px-4">Especificação OpenAPI 3.1.0 atualizada</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#222836]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12151D] border-b border-[#222836] text-[#8B97AE]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Código HTTP</th>
                    <th className="py-3 px-4 font-medium">Significado</th>
                    <th className="py-3 px-4 font-medium">Quando ocorre</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2230] text-[#CBD5E8] font-mono tabular-nums">
                  <tr>
                    <td className="py-2.5 px-4 text-[#4ADE80] font-semibold">200</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Sucesso</td>
                    <td className="py-2.5 px-4 font-sans">Dados JSON ou arquivo binário MP3 retornado corretamente.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#FCD34D] font-semibold">400</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Requisição inválida</td>
                    <td className="py-2.5 px-4 font-sans">JSON malformado ou requisição rejeitada por sintaxe incorreta.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#FCD34D] font-semibold">404</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Recurso não encontrado</td>
                    <td className="py-2.5 px-4 font-sans">Endpoint inexistente, voz não localizada ou áudio ausente no histórico.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#FCD34D] font-semibold">422</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Erro de validação</td>
                    <td className="py-2.5 px-4 font-sans">Texto vazio, acima do limite, voice_id inválido, page/page_size ou sort_by fora do permitido.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#F87171] font-semibold">429</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Limite de requisições</td>
                    <td className="py-2.5 px-4 font-sans">Cota temporária do provedor ou do modelo s3-pro-free atingida.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#F87171] font-semibold">500</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Erro interno</td>
                    <td className="py-2.5 px-4 font-sans">Falha inesperada ao processar a solicitação no servidor.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#F87171] font-semibold">502</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Erro do provedor</td>
                    <td className="py-2.5 px-4 font-sans">Provedor indisponível, erro upstream ou resposta de áudio inválida/vazia.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#F87171] font-semibold">504</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Tempo limite excedido</td>
                    <td className="py-2.5 px-4 font-sans">A resposta do provedor ultrapassou o tempo limite configurado.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 8. Exemplos práticos */}
        {isSectionVisible('exemplos-praticos') && (
          <section id="exemplos-praticos" className="scroll-mt-6 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">8. Exemplos práticos de integração</h2>
              <p className="text-sm text-[#9DA8BE]">
                Trechos prontos para uso apontando para os endpoints reais deste servidor, sem necessidade de chaves no código cliente.
              </p>
            </div>

            <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#12151D] border border-[#222836] w-fit">
              {(
                [
                  ['html', 'HTML'],
                  ['react', 'React'],
                  ['javascript', 'JavaScript'],
                  ['python', 'Python'],
                  ['php', 'PHP'],
                  ['nodejs', 'Node.js'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setIntegrationTab(id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    integrationTab === id
                      ? 'bg-[#22293A] text-white'
                      : 'text-[#8B97AE] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <CodeBlock
              title={integrationExamples[integrationTab].title}
              language={integrationExamples[integrationTab].lang}
              code={integrationExamples[integrationTab].code}
            />
          </section>
        )}

        {/* 9. Experimentar API */}
        {isSectionVisible('experimentar') && (
          <section id="experimentar" className="scroll-mt-6">
            <ApiPlayground />
          </section>
        )}
      </div>
    </div>
  );
}
