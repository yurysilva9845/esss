import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, Loader2, Search } from 'lucide-react';
import { fetchAvailableLanguages } from '../../services/api';
import type { LanguageOption, PublicConfig, TtsProvider } from '../../types/voxai';
import { ApiPlayground } from './ApiPlayground';
import { CodeBlock } from './CodeBlock';
import {
  PUBLIC_API_ROUTES,
  buildAllRoutesText,
  buildFullDocumentationMarkdown,
  copyToClipboard,
} from './copyUtils';

interface DocumentationViewProps {
  config: PublicConfig | null;
}

interface DocSection {
  id: string;
  title: string;
  keywords: string;
}

const DOC_SECTIONS: DocSection[] = [
  {
    id: 'introducao',
    title: '1. Introdução',
    keywords: 'visao geral base url fish audio freetts speechify simba s3-pro-free sem autenticacao',
  },
  {
    id: 'provedores-modelos',
    title: '2. Provedores e modelos',
    keywords: 'get api models provider fish_audio freetts speechify simba-3.5 simba-3.2 simba-3.0 s3-pro-free escolher modelo',
  },
  {
    id: 'busca-vozes',
    title: '3. Busca de vozes',
    keywords: 'get api voices provider model free_only search language page page_size gender tags sort_by paginacao',
  },
  {
    id: 'geracao-voz',
    title: '4. Geração de voz e parâmetros',
    keywords: 'post api synthesize stream provider speechify_model text voice_id mp3 wav ogg aac rate pitch ssml streaming',
  },
  {
    id: 'download-mp3',
    title: '5. Download de áudio e SRT',
    keywords: 'blob fetch python requests curl powershell baixar mp3 wav ogg aac srt legendas freetts',
  },
  {
    id: 'amostras',
    title: '6. Reprodução de amostras',
    keywords: 'sample_audio_url html audio preview demonstracao speechify fish freetts',
  },
  {
    id: 'idiomas',
    title: '7. Idiomas disponíveis',
    keywords: 'get api voices languages provider pt en es fr de it ru ja zh ko idiomas filtro dinamico',
  },
  {
    id: 'endpoints-http',
    title: '8. Endpoints e códigos HTTP',
    keywords: '200 400 404 422 429 500 502 504 tabela erros rotas models voices synthesize stream history srt',
  },
  {
    id: 'exemplos-praticos',
    title: '9. Exemplos práticos',
    keywords: 'html react javascript python php nodejs integracao provider modelo',
  },
  {
    id: 'experimentar',
    title: '10. Experimentar API',
    keywords: 'testador interativo playground testar endpoint provider modelo',
  },
];

type DownloadLang = 'javascript' | 'python' | 'curl' | 'powershell';
type IntegrationLang = 'html' | 'react' | 'javascript' | 'python' | 'php' | 'nodejs';
type SynthProviderTab = 'fish_audio' | 'speechify' | 'freetts';

export function DocumentationView({ config }: DocumentationViewProps) {
  const [docSearch, setDocSearch] = useState('');
  const [synthTab, setSynthTab] = useState<SynthProviderTab>('speechify');
  const [downloadTab, setDownloadTab] = useState<DownloadLang>('javascript');
  const [integrationTab, setIntegrationTab] = useState<IntegrationLang>('javascript');
  const [langProvider, setLangProvider] = useState<TtsProvider>('speechify');
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [loadingLangs, setLoadingLangs] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const baseUrl =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const apiVersion = config?.version ?? '2.0.0';

  const triggerCopy = async (key: string, content: string) => {
    const ok = await copyToClipboard(content);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    }
  };

  useEffect(() => {
    let active = true;
    setLoadingLangs(true);
    fetchAvailableLanguages(langProvider)
      .then((res) => {
        if (active) setLanguages(res.languages);
      })
      .catch(() => {
        if (active) setLanguages([]);
      })
      .finally(() => {
        if (active) setLoadingLangs(false);
      });
    return () => {
      active = false;
    };
  }, [langProvider]);

  const visibleSections = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return DOC_SECTIONS;
    return DOC_SECTIONS.filter(
      (sec) => sec.title.toLowerCase().includes(q) || sec.keywords.includes(q)
    );
  }, [docSearch]);

  const isSectionVisible = (id: string) => visibleSections.some((s) => s.id === id);

  const modelsResponseExample = `{
  "default_provider": "fish_audio",
  "default_model": "s3-pro-free",
  "providers": [
    {
      "id": "fish_audio",
      "name": "Fish Audio — S3 Pro Free",
      "default_model": "s3-pro-free",
      "models": ["s3-pro-free"],
      "configured": true
    },
    {
      "id": "freetts",
      "name": "FreeTTS API — Vozes Neurais",
      "default_model": "freetts-neural",
      "models": ["freetts-neural"],
      "configured": false
    },
    {
      "id": "speechify",
      "name": "Speechify API — Simba",
      "default_model": "simba-3.5",
      "models": ["simba-3.5", "simba-3.2", "simba-3.0"],
      "configured": false
    }
  ],
  "models": [
    {
      "id": "simba-3.5",
      "provider": "speechify",
      "name": "Speechify — Simba 3.5 (Recomendado)",
      "formats": ["mp3", "wav", "ogg", "aac"],
      "max_text_length": 20000,
      "supports_streaming": true,
      "supports_ssml": true,
      "default_voice_id": "fabio-agent"
    }
  ],
  "total": 5
}`;

  const voiceResponseExample = `{
  "items": [
    {
      "id": "speechify-fabio-agent",
      "voice_id": "fabio-agent",
      "reference_id": "fabio-agent",
      "name": "Fábio",
      "description": "Voz oficial Speechify em Português (Brasil) compatível com Simba 3.5 e 3.0.",
      "languages": ["pt"],
      "gender": "male",
      "tags": ["pt-BR", "simba-3.5", "simba-3.0", "staff-pick"],
      "speechifyModels": ["simba-3.5", "simba-3.0"],
      "sample_audio_url": "https://docs.speechify.ai/voices/fabio-agent.mp3",
      "source": "speechify"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "returned": 10,
    "total": 10,
    "total_is_exact": true,
    "has_more": false
  }
}`;

  const synthExamples: Record<
    SynthProviderTab,
    { title: string; subtitle: string; standardJson: string; streamCurl: string }
  > = {
    speechify: {
      title: 'Speechify API (Simba 3.5, 3.2 e 3.0)',
      subtitle:
        'Escolha o modelo em "speechify_model" (simba-3.5 para 48 idiomas, simba-3.2 para inglês ou simba-3.0 para 6 idiomas), formato (mp3, wav, ogg, aac), idioma opcional e SSML (<speak>...</speak>).',
      standardJson: `{
  "provider": "speechify",
  "speechify_model": "simba-3.5",
  "text": "<speak>Olá! <break time=\\"500ms\\"/> Esta narração usa o modelo Simba 3.5 da Speechify.</speak>",
  "voice_id": "fabio-agent",
  "language": "pt-BR",
  "audio_format": "mp3",
  "mp3_bitrate": 128,
  "speed": 1.0,
  "saveToHistory": true
}`,
      streamCurl: `# Streaming real com Speechify Simba 3.5 (MP3, OGG ou AAC)
curl -X POST "${baseUrl}/api/synthesize/stream" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "speechify",
    "speechify_model": "simba-3.5",
    "voice_id": "fabio-agent",
    "language": "pt-BR",
    "audio_format": "mp3",
    "text": "Streaming progressivo em tempo real com Speechify Simba 3.5."
  }' \\
  --output speechify-stream.mp3`,
    },
    fish_audio: {
      title: 'Fish Audio (S3 Pro Free)',
      subtitle:
        'Provedor padrão (pode omitir "provider"). Modelo fixado no servidor em s3-pro-free, com suporte a tags emocionais inline como [excited], [whispering], [laughing] e [break].',
      standardJson: `{
  "provider": "fish_audio",
  "text": "[excited] Olá! Esta demonstração utiliza o modelo gratuito s3-pro-free da Fish Audio.",
  "voice_id": "933563129e564b19a115bedd57b7406a",
  "speed": 1.0,
  "mp3_bitrate": 128,
  "saveToHistory": true
}`,
      streamCurl: `# Streaming real com Fish Audio (s3-pro-free)
curl -X POST "${baseUrl}/api/synthesize/stream" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "fish_audio",
    "voice_id": "933563129e564b19a115bedd57b7406a",
    "text": "[excited] Áudio em streaming contínuo com Fish Audio S3 Pro Free!"
  }' \\
  --output fish-stream.mp3`,
    },
    freetts: {
      title: 'FreeTTS API (2.489+ Vozes Neurais + SRT)',
      subtitle:
        'Permite escolher formato (mp3, mp3-hd, wav, ogg), velocidade percentual (rate), ajuste de tom (pitch) e baixar legendas SRT sincronizadas via cabeçalho X-VoxAI-Srt-Url.',
      standardJson: `{
  "provider": "freetts",
  "text": "Olá! Esta narração usa a FreeTTS API com controle de velocidade e tom.",
  "voice_id": "pt-BR-FranciscaNeural",
  "output_format": "mp3",
  "rate": "+0%",
  "pitch": "+0Hz",
  "saveToHistory": true
}`,
      streamCurl: `# Síntese na FreeTTS API + leitura do cabeçalho de legendas SRT
curl -i -X POST "${baseUrl}/api/synthesize" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "freetts",
    "voice_id": "pt-BR-FranciscaNeural",
    "output_format": "mp3",
    "rate": "+10%",
    "pitch": "+2Hz",
    "text": "Olá! Este áudio também gera legendas SRT sincronizadas."
  }' \\
  --output freetts-audio.mp3`,
    },
  };

  const downloadExamples: Record<DownloadLang, { title: string; lang: string; code: string }> = {
    javascript: {
      title: 'JavaScript (escolher provedor/modelo + baixar áudio)',
      lang: 'javascript',
      code: `async function gerarEBaixarAudio({
  provider = 'speechify',
  model = 'simba-3.5',
  voiceId = 'fabio-agent',
  text,
  format = 'mp3',
}) {
  const payload = {
    provider,
    text,
    voice_id: voiceId,
    ...(provider === 'speechify'
      ? { speechify_model: model, audio_format: format, language: 'pt-BR' }
      : {}),
    ...(provider === 'freetts'
      ? { output_format: format, rate: '+0%', pitch: '+0Hz' }
      : {}),
  };

  const response = await fetch('${baseUrl}/api/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const erro = await response.json();
    throw new Error(erro.error || 'Falha ao gerar áudio');
  }

  // Cabeçalhos informativos retornados pelo servidor
  const usedModel = response.headers.get('X-VoxAI-Model');
  const srtUrl = response.headers.get('X-VoxAI-Srt-Url'); // preenchido na FreeTTS
  console.log('Modelo usado:', usedModel, 'SRT:', srtUrl);

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = \`voxai-\${provider}.\${format === 'mp3-hd' ? 'mp3' : format}\`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

gerarEBaixarAudio({
  provider: 'speechify',
  model: 'simba-3.5',
  voiceId: 'fabio-agent',
  text: 'Olá! Áudio gerado escolhendo provedor e modelo.',
});`,
    },
    python: {
      title: 'Python (requests — escolhendo provedor, modelo e formato)',
      lang: 'python',
      code: `import requests

BASE = "${baseUrl}"

# Exemplo com Speechify Simba 3.5 (altere provider para "fish_audio" ou "freetts")
payload = {
    "provider": "speechify",
    "speechify_model": "simba-3.5",
    "voice_id": "fabio-agent",
    "language": "pt-BR",
    "audio_format": "mp3",
    "text": "Olá! Esta é uma demonstração escolhendo o modelo pela API.",
}

response = requests.post(f"{BASE}/api/synthesize", json=payload, timeout=60)
response.raise_for_status()

with open("voxai-audio.mp3", "wb") as arquivo:
    arquivo.write(response.content)

print("Provedor:", response.headers.get("X-VoxAI-Provider"))
print("Modelo:", response.headers.get("X-VoxAI-Model"))

# Se usar provider="freetts", você também pode baixar as legendas SRT:
srt_url = response.headers.get("X-VoxAI-Srt-Url")
if srt_url:
    srt_resp = requests.get(f"{BASE}{srt_url}", timeout=30)
    with open("voxai-legendas.srt", "w", encoding="utf-8") as f:
        f.write(srt_resp.text)`,
    },
    curl: {
      title: 'cURL (Speechify, Fish Audio, FreeTTS e legendas SRT)',
      lang: 'bash',
      code: `# 1. Listar todos os modelos e provedores disponíveis
curl "${baseUrl}/api/models"

# 2. Gerar áudio com Speechify Simba 3.5 em MP3
curl -X POST "${baseUrl}/api/synthesize" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "speechify",
    "speechify_model": "simba-3.5",
    "voice_id": "fabio-agent",
    "language": "pt-BR",
    "audio_format": "mp3",
    "text": "Olá! Áudio sintetizado com Speechify Simba 3.5."
  }' \\
  --output speechify-simba35.mp3

# 3. Gerar áudio com Fish Audio (s3-pro-free)
curl -X POST "${baseUrl}/api/synthesize" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "fish_audio",
    "voice_id": "933563129e564b19a115bedd57b7406a",
    "text": "Olá! Áudio sintetizado com Fish Audio S3 Pro Free."
  }' \\
  --output fish-s3pro.mp3

# 4. Baixar legendas SRT de uma síntese FreeTTS (usando fileId do header X-VoxAI-File-Id)
curl "${baseUrl}/api/freetts/srt/SEU_FILE_ID" --output legendas.srt`,
    },
    powershell: {
      title: 'PowerShell',
      lang: 'powershell',
      code: `$body = @{
  provider = "speechify"
  speechify_model = "simba-3.5"
  voice_id = "fabio-agent"
  language = "pt-BR"
  audio_format = "mp3"
  text = "Olá! Demonstração em PowerShell escolhendo o modelo Simba 3.5."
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
      title: 'Site HTML com seletor de provedor e modelo',
      lang: 'html',
      code: `<!doctype html>
<html lang="pt-BR">
  <body>
    <select id="provedor">
      <option value="fish_audio">Fish Audio (s3-pro-free)</option>
      <option value="speechify">Speechify (simba-3.5)</option>
      <option value="freetts">FreeTTS API (Vozes Neurais)</option>
    </select>
    <textarea id="texto" rows="4">Olá! Áudio gerado via VoxAI Studio API.</textarea>
    <button id="gerar">Gerar e Ouvir</button>
    <audio id="player" controls></audio>

    <script>
      const VOZ_PADRAO = {
        fish_audio: '933563129e564b19a115bedd57b7406a',
        speechify: 'fabio-agent',
        freetts: 'pt-BR-FranciscaNeural',
      };

      document.getElementById('gerar').addEventListener('click', async () => {
        const provider = document.getElementById('provedor').value;
        const text = document.getElementById('texto').value;

        const res = await fetch('${baseUrl}/api/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider,
            voice_id: VOZ_PADRAO[provider],
            text,
            ...(provider === 'speechify'
              ? { speechify_model: 'simba-3.5', language: 'pt-BR', audio_format: 'mp3' }
              : {}),
          }),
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
      title: 'Componente React carregando modelos via GET /api/models',
      lang: 'typescript',
      code: `import { useEffect, useState } from 'react';

interface ModelOption {
  id: string;
  provider: 'fish_audio' | 'freetts' | 'speechify';
  name: string;
  default_voice_id: string;
}

export function GeradorMultiModelo() {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedId, setSelectedId] = useState('simba-3.5');
  const [texto, setTexto] = useState('Olá! Testando múltiplos modelos na VoxAI Studio API.');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  useEffect(() => {
    fetch('${baseUrl}/api/models')
      .then((r) => r.json())
      .then((data) => setModels(data.models || []));
  }, []);

  async function sintetizar() {
    const model = models.find((m) => m.id === selectedId);
    if (!model) return;

    const res = await fetch('${baseUrl}/api/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: model.provider,
        voice_id: model.default_voice_id,
        text: texto,
        ...(model.provider === 'speechify' ? { speechify_model: model.id, audio_format: 'mp3' } : {}),
      }),
    });
    if (!res.ok) throw new Error('Falha ao gerar áudio');
    const blob = await res.blob();
    setAudioUrl(URL.createObjectURL(blob));
  }

  return (
    <div>
      <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
        {models.map((m) => (
          <option key={m.id} value={m.id}>{m.name}</option>
        ))}
      </select>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} />
      <button onClick={sintetizar}>Gerar Áudio</button>
      {audioUrl && <audio controls src={audioUrl} />}
    </div>
  );
}`,
    },
    javascript: {
      title: 'JavaScript (Descobrir modelos + buscar vozes + sintetizar)',
      lang: 'javascript',
      code: `// 1. Listar modelos disponíveis no servidor
const { models } = await (await fetch('${baseUrl}/api/models')).json();
console.log('Modelos:', models.map((m) => \`\${m.provider}/\${m.id}\`));

// 2. Buscar vozes Speechify compatíveis com Simba 3.5 em português
const busca = await fetch('${baseUrl}/api/voices?provider=speechify&model=simba-3.5&language=pt&page_size=10');
const { items } = await busca.json();
const vozEscolhida = items[0];

// 3. Sintetizar escolhendo provedor, modelo e formato
const sintese = await fetch('${baseUrl}/api/synthesize', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    provider: 'speechify',
    speechify_model: 'simba-3.5',
    language: 'pt-BR',
    audio_format: 'mp3',
    voice_id: vozEscolhida.voice_id,
    text: 'Olá! Voz e modelo escolhidos dinamicamente pela API.',
  }),
});

const audioBlob = await sintese.blob();
new Audio(URL.createObjectURL(audioBlob)).play();`,
    },
    python: {
      title: 'Python (Listar modelos + pesquisar vozes + salvar áudio)',
      lang: 'python',
      code: `import requests

BASE = "${baseUrl}"

# 1. Consultar modelos e provedores disponíveis
models_data = requests.get(f"{BASE}/api/models", timeout=15).json()
print("Modelos:", [f"{m['provider']}:{m['id']}" for m in models_data["models"]])

# 2. Buscar vozes em português no provedor desejado (fish_audio, freetts ou speechify)
voices = requests.get(
    f"{BASE}/api/voices",
    params={"provider": "speechify", "model": "simba-3.5", "language": "pt", "page_size": 5},
    timeout=30,
).json()["items"]

# 3. Gerar áudio escolhendo provedor e modelo
audio_resp = requests.post(
    f"{BASE}/api/synthesize",
    json={
        "provider": "speechify",
        "speechify_model": "simba-3.5",
        "voice_id": voices[0]["voice_id"],
        "language": "pt-BR",
        "audio_format": "mp3",
        "text": "Olá! Áudio sintetizado em Python com Simba 3.5.",
    },
    timeout=60,
)
audio_resp.raise_for_status()

with open("saida.mp3", "wb") as f:
    f.write(audio_resp.content)`,
    },
    php: {
      title: 'PHP (cURL com seleção de provedor e modelo)',
      lang: 'php',
      code: `<?php
$payload = json_encode([
    'provider' => 'speechify',
    'speechify_model' => 'simba-3.5',
    'voice_id' => 'fabio-agent',
    'language' => 'pt-BR',
    'audio_format' => 'mp3',
    'text' => 'Olá! Integração em PHP escolhendo provedor e modelo.',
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
    echo "Arquivo salvo com sucesso.";
}`,
    },
    nodejs: {
      title: 'Node.js (fetch nativo + streaming / múltiplos provedores)',
      lang: 'javascript',
      code: `import fs from 'node:fs/promises';

const response = await fetch('${baseUrl}/api/synthesize', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    provider: 'speechify', // ou 'fish_audio' | 'freetts'
    speechify_model: 'simba-3.5', // 'simba-3.5' | 'simba-3.2' | 'simba-3.0'
    voice_id: 'fabio-agent',
    language: 'pt-BR',
    audio_format: 'mp3',
    text: 'Olá! Exemplo em Node.js escolhendo o modelo pela API.',
  }),
});

if (!response.ok) {
  console.error(await response.json());
  process.exit(1);
}

const buffer = Buffer.from(await response.arrayBuffer());
await fs.writeFile('voxai-audio.mp3', buffer);
console.log(
  'Salvo:',
  buffer.byteLength,
  'bytes ·',
  response.headers.get('x-voxai-provider'),
  response.headers.get('x-voxai-model')
);`,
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

        <div className="pt-3 border-t border-[#1D2331] space-y-2 text-xs">
          <div className="text-[11px] text-[#6F7C94] px-2">Cópia rápida</div>
          <button
            type="button"
            onClick={() =>
              triggerCopy('sidebar-full-doc', buildFullDocumentationMarkdown(baseUrl, apiVersion))
            }
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#1A2133] border border-[#2B3650] text-[#E5ECFA] hover:border-[#4F7CFF] hover:text-white transition-colors"
          >
            <span className="truncate">
              {copiedKey === 'sidebar-full-doc' ? 'Documentação copiada!' : 'Copiar toda documentação'}
            </span>
            {copiedKey === 'sidebar-full-doc' ? (
              <Check className="h-3.5 w-3.5 text-[#22C55E] shrink-0" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-[#8EB0FF] shrink-0" />
            )}
          </button>
          <button
            type="button"
            onClick={() => triggerCopy('sidebar-all-routes', buildAllRoutesText(baseUrl))}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#161B27] border border-[#242C3E] text-[#94A0B8] hover:border-[#4F7CFF] hover:text-white transition-colors"
          >
            <span className="truncate">
              {copiedKey === 'sidebar-all-routes' ? 'Rotas copiadas!' : 'Copiar todas as rotas'}
            </span>
            {copiedKey === 'sidebar-all-routes' ? (
              <Check className="h-3.5 w-3.5 text-[#22C55E] shrink-0" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0" />
            )}
          </button>
        </div>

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
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="text-xs text-[#8B97AE] font-mono">
                  VoxAI Studio API · Versão {apiVersion} · 3 Provedores Integrados
                </div>
                <h2 className="text-2xl font-bold text-[#F4F6FA] tracking-tight">
                  Documentação Pública da VoxAI Studio API
                </h2>
                <p className="text-sm leading-relaxed text-[#A4B0C6] max-w-3xl">
                  API REST unificada para consultar modelos, pesquisar vozes e sintetizar áudio natural em{' '}
                  <strong className="text-[#F1F4F9] font-medium">Fish Audio</strong> (<code className="font-mono text-[#8EB0FF]">s3-pro-free</code>),{' '}
                  <strong className="text-[#F1F4F9] font-medium">FreeTTS API</strong> (<code className="font-mono text-[#8EB0FF]">freetts-neural</code> com 2.489+ vozes e legendas SRT) e{' '}
                  <strong className="text-[#F1F4F9] font-medium">Speechify API</strong> (<code className="font-mono text-[#8EB0FF]">simba-3.5</code>,{' '}
                  <code className="font-mono text-[#8EB0FF]">simba-3.2</code> e{' '}
                  <code className="font-mono text-[#8EB0FF]">simba-3.0</code> em 48 idiomas com SSML e streaming real). Todas as chaves ficam protegidas exclusivamente no servidor.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    triggerCopy('hero-full-doc', buildFullDocumentationMarkdown(baseUrl, apiVersion))
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#4F7CFF] hover:bg-[#3F6DF5] text-xs font-semibold text-white transition-colors whitespace-nowrap"
                >
                  {copiedKey === 'hero-full-doc' ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Documentação copiada</span>
                    </>
                  ) : (
                    <>
                      <FileText className="h-3.5 w-3.5" />
                      <span>Copiar documentação completa</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => triggerCopy('hero-all-routes', buildAllRoutesText(baseUrl))}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#161B27] border border-[#2B354B] hover:border-[#4F7CFF] text-xs font-medium text-[#DCE3F0] hover:text-white transition-colors whitespace-nowrap"
                >
                  {copiedKey === 'hero-all-routes' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                      <span>Rotas copiadas</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copiar todas as rotas</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-y border-[#202634] py-4 text-xs">
              <div>
                <div className="text-[#738099]">URL Base</div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="font-mono text-[#F1F4F9] break-all">{baseUrl}</span>
                  <button
                    type="button"
                    onClick={() => triggerCopy('base-url', baseUrl)}
                    title="Copiar URL Base"
                    className="p-1 rounded text-[#8B97AE] hover:text-white hover:bg-[#1C2232] shrink-0"
                  >
                    {copiedKey === 'base-url' ? (
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div>
                <div className="text-[#738099]">Provedores suportados</div>
                <div className="mt-1 font-mono text-[#F1F4F9]">fish_audio · freetts · speechify</div>
              </div>
              <div>
                <div className="text-[#738099]">Modelos selecionáveis</div>
                <div className="mt-1 font-mono text-[#8EB0FF]">s3-pro-free · neural · simba-3.5/3.2/3.0</div>
              </div>
              <div>
                <div className="text-[#738099]">Autenticação cliente</div>
                <div className="mt-1 font-medium text-[#4ADE80]">Não exigida (chaves no backend)</div>
              </div>
            </div>
          </section>
        )}

        {/* 2. Provedores e modelos */}
        {isSectionVisible('provedores-modelos') && (
          <section id="provedores-modelos" className="scroll-mt-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">2. Provedores e escolha de modelos</h2>
              <p className="text-sm text-[#9DA8BE]">
                Consulte dinamicamente os provedores e modelos disponíveis em{' '}
                <code className="font-mono text-[#4ADE80]">GET /api/models</code> (com filtro opcional{' '}
                <code className="font-mono text-[#8EB0FF]">?provider=fish_audio|freetts|speechify</code>) ou em{' '}
                <code className="font-mono text-[#4ADE80]">GET /api/config</code>. Para escolher o motor na síntese, envie{' '}
                <code className="font-mono text-[#8EB0FF]">provider</code> e, no caso da Speechify,{' '}
                <code className="font-mono text-[#8EB0FF]">speechify_model</code>.
              </p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#222836]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12151D] border-b border-[#222836] text-[#8B97AE]">
                  <tr>
                    <th className="py-3 px-4 font-medium">provider</th>
                    <th className="py-3 px-4 font-medium">Modelo</th>
                    <th className="py-3 px-4 font-medium">Idiomas</th>
                    <th className="py-3 px-4 font-medium">Formatos</th>
                    <th className="py-3 px-4 font-medium">Limite</th>
                    <th className="py-3 px-4 font-medium">Recursos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2230] text-[#CBD5E8]">
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#4ADE80]">fish_audio</td>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">s3-pro-free</td>
                    <td className="py-3 px-4">Multilíngue (PT, EN, ES, JA, ZH...)</td>
                    <td className="py-3 px-4 font-mono">mp3</td>
                    <td className="py-3 px-4 font-mono tabular-nums">5.000</td>
                    <td className="py-3 px-4">Streaming real, tags <code className="font-mono">[excited]</code>/<code className="font-mono">[break]</code></td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#4ADE80]">freetts</td>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">freetts-neural</td>
                    <td className="py-3 px-4">140+ idiomas (2.489+ vozes)</td>
                    <td className="py-3 px-4 font-mono">mp3, mp3-hd, wav, ogg</td>
                    <td className="py-3 px-4 font-mono tabular-nums">5.000</td>
                    <td className="py-3 px-4">Controle <code className="font-mono">rate</code>/<code className="font-mono">pitch</code> + legendas SRT</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#4ADE80]">speechify</td>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">simba-3.5</td>
                    <td className="py-3 px-4">48 idiomas (PT-BR, PT-PT, EN, ES...)</td>
                    <td className="py-3 px-4 font-mono">mp3, wav, ogg, aac</td>
                    <td className="py-3 px-4 font-mono tabular-nums">20.000</td>
                    <td className="py-3 px-4">Recomendado, SSML, streaming real</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#4ADE80]">speechify</td>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">simba-3.2</td>
                    <td className="py-3 px-4">Inglês (en-US, en-GB)</td>
                    <td className="py-3 px-4 font-mono">mp3, wav, ogg, aac</td>
                    <td className="py-3 px-4 font-mono tabular-nums">20.000</td>
                    <td className="py-3 px-4">Inglês expressivo, SSML, streaming real</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#4ADE80]">speechify</td>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">simba-3.0</td>
                    <td className="py-3 px-4">6 idiomas (en, de, es, fr, it, pt-BR)</td>
                    <td className="py-3 px-4 font-mono">mp3, wav, ogg, aac</td>
                    <td className="py-3 px-4 font-mono tabular-nums">20.000</td>
                    <td className="py-3 px-4">SSML, streaming real</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <CodeBlock
              title="Consultar provedores e modelos disponíveis (GET /api/models)"
              language="bash"
              code={`# Listar todos os provedores e modelos disponíveis (com status configured)
curl "${baseUrl}/api/models"

# Filtrar apenas os modelos da Speechify (simba-3.5, simba-3.2, simba-3.0)
curl "${baseUrl}/api/models?provider=speechify"

# Verificar status de credenciais de todos os provedores
curl "${baseUrl}/api/health"`}
            />

            <CodeBlock
              title="Exemplo de resposta — GET /api/models"
              language="json"
              code={modelsResponseExample}
            />
          </section>
        )}

        {/* 3. Busca de vozes */}
        {isSectionVisible('busca-vozes') && (
          <section id="busca-vozes" className="scroll-mt-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">3. Busca de vozes por provedor e modelo</h2>
              <p className="text-sm text-[#9DA8BE]">
                O endpoint <code className="font-mono text-[#4ADE80]">GET /api/voices</code> aceita o parâmetro{' '}
                <code className="font-mono text-[#8EB0FF]">provider</code> para consultar o catálogo da Fish Audio (padrão), FreeTTS API ou Speechify — incluindo filtro por modelo Simba (<code className="font-mono text-[#8EB0FF]">model</code>) e vozes gratuitas (<code className="font-mono text-[#8EB0FF]">free_only</code>).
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
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">provider</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">
                      Seleciona o catálogo: <code className="font-mono">fish_audio</code> (padrão), <code className="font-mono">freetts</code> ou <code className="font-mono">speechify</code>.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">model</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">
                      Usado com <code className="font-mono">provider=speechify</code> para filtrar vozes compatíveis com <code className="font-mono">simba-3.5</code>, <code className="font-mono">simba-3.2</code> ou <code className="font-mono">simba-3.0</code>.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">free_only</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">boolean</td>
                    <td className="py-3 px-4">
                      Usado com <code className="font-mono">provider=freetts</code>: retorna apenas vozes do plano gratuito (<code className="font-mono">true</code>).
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">search</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Pesquisa por nome, descrição, voice_id ou palavra-chave.</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">language</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Filtra por código de idioma ISO/BCP-47 (ex.: pt, pt-BR, en, es, ja, zh).</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">gender</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">Filtro de sexo / gênero vocal: female, male ou neutral.</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">age / style / tags</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">
                      Faixa etária (<code className="font-mono">young</code>, <code className="font-mono">middle-aged</code>, <code className="font-mono">old</code>), estilo (<code className="font-mono">narration</code>, <code className="font-mono">calm</code>, <code className="font-mono">gaming</code>) e tags separadas por vírgula.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">author / has_sample</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string / boolean</td>
                    <td className="py-3 px-4">Filtra por criador ou exibe apenas vozes com prévia de áudio (<code className="font-mono">has_sample=true</code>).</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">sort_by</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">string</td>
                    <td className="py-3 px-4">
                      Ordenação: <code className="font-mono">task_count</code> (populares), <code className="font-mono">score</code> (relevantes), <code className="font-mono">created_at</code> (recentes) ou <code className="font-mono">like_count</code>.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono text-[#8EB0FF]">page / page_size</td>
                    <td className="py-3 px-4 font-mono text-[#8B97AE]">integer</td>
                    <td className="py-3 px-4">Paginação real (padrão: page=1, page_size=20, máximo 100).</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <CodeBlock
              title="Exemplos de consultas em GET /api/voices (por provedor e modelo)"
              language="bash"
              code={`# Speechify: vozes em português compatíveis com o modelo Simba 3.5
curl "${baseUrl}/api/voices?provider=speechify&model=simba-3.5&language=pt"

# Speechify: vozes em inglês otimizadas para o modelo Simba 3.2
curl "${baseUrl}/api/voices?provider=speechify&model=simba-3.2&page_size=20"

# FreeTTS API: vozes neurais gratuitas em português
curl "${baseUrl}/api/voices?provider=freetts&free_only=true&language=pt"

# Fish Audio (padrão): vozes femininas em português com tags e ordenação
curl "${baseUrl}/api/voices?provider=fish_audio&language=pt&gender=female&tags=calm,narration&sort_by=task_count"

# Paginação mantendo filtros
curl "${baseUrl}/api/voices?provider=freetts&language=en&page=2&page_size=20"`}
            />

            <CodeBlock
              title="Exemplo de resposta JSON — GET /api/voices?provider=speechify&language=pt"
              language="json"
              code={voiceResponseExample}
            />
          </section>
        )}

        {/* 4. Geração de voz e escolha de modelo */}
        {isSectionVisible('geracao-voz') && (
          <section id="geracao-voz" className="scroll-mt-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">4. Geração de voz e parâmetros por modelo</h2>
              <p className="text-sm text-[#9DA8BE]">
                Envie <code className="font-mono text-[#FCD34D]">POST /api/synthesize</code> (download completo) ou{' '}
                <code className="font-mono text-[#FCD34D]">POST /api/synthesize/stream</code> (streaming progressivo para Fish Audio e Speechify). Escolha o provedor em{' '}
                <code className="font-mono text-[#8EB0FF]">provider</code> e o modelo Simba em{' '}
                <code className="font-mono text-[#8EB0FF]">speechify_model</code>.
              </p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#222836]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12151D] border-b border-[#222836] text-[#8B97AE]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Campo JSON</th>
                    <th className="py-3 px-4 font-medium">Aplica-se a</th>
                    <th className="py-3 px-4 font-medium">Descrição</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2230] text-[#CBD5E8]">
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">provider</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">Todos</td>
                    <td className="py-2.5 px-4">
                      <code className="font-mono">fish_audio</code> (padrão), <code className="font-mono">freetts</code> ou <code className="font-mono">speechify</code>.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">text</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">Todos (obrigatório)</td>
                    <td className="py-2.5 px-4">
                      Texto a sintetizar. Aceita tags <code className="font-mono">[excited]</code> na Fish Audio e SSML <code className="font-mono">&lt;speak&gt;...&lt;/speak&gt;</code> na Speechify.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">voice_id</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">Todos</td>
                    <td className="py-2.5 px-4">
                      ID da voz obtido em <code className="font-mono">GET /api/voices</code> (ex.: <code className="font-mono">fabio-agent</code>, <code className="font-mono">pt-BR-FranciscaNeural</code> ou hash Fish Audio).
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">speechify_model</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">speechify</td>
                    <td className="py-2.5 px-4">
                      Escolhe o modelo Simba: <code className="font-mono">simba-3.5</code> (padrão, 48 idiomas), <code className="font-mono">simba-3.2</code> (inglês) ou <code className="font-mono">simba-3.0</code> (6 idiomas). Modelos aposentados retornam HTTP 422.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">language</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">speechify</td>
                    <td className="py-2.5 px-4">
                      Idioma opcional em BCP-47 para orientar a pronúncia (ex.: <code className="font-mono">pt-BR</code>, <code className="font-mono">pt-PT</code>, <code className="font-mono">en-US</code>, <code className="font-mono">es-ES</code>).
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">audio_format</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">speechify</td>
                    <td className="py-2.5 px-4">
                      Formato de saída: <code className="font-mono">mp3</code> (padrão), <code className="font-mono">wav</code>, <code className="font-mono">ogg</code> ou <code className="font-mono">aac</code>. (Streaming suporta mp3, ogg e aac.)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">output_format</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">freetts</td>
                    <td className="py-2.5 px-4">
                      Formato na FreeTTS: <code className="font-mono">mp3</code> (padrão), <code className="font-mono">mp3-hd</code>, <code className="font-mono">wav</code> ou <code className="font-mono">ogg</code>.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">speed / mp3_bitrate</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">fish_audio, speechify</td>
                    <td className="py-2.5 px-4">
                      Velocidade de <code className="font-mono">0.5</code> a <code className="font-mono">2.0</code> (padrão 1.0) e bitrate MP3 em <code className="font-mono">64</code>, <code className="font-mono">128</code> ou <code className="font-mono">192</code> kbps.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">rate / pitch</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">freetts</td>
                    <td className="py-2.5 px-4">
                      Velocidade percentual (<code className="font-mono">-50%</code> a <code className="font-mono">+100%</code>) e ajuste de tom (<code className="font-mono">-20Hz</code> a <code className="font-mono">+20Hz</code>).
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">saveToHistory</td>
                    <td className="py-2.5 px-4 font-mono text-[#8B97AE]">Todos</td>
                    <td className="py-2.5 px-4">
                      Define se o áudio gerado é salvo em <code className="font-mono">/api/history</code> (padrão: <code className="font-mono">true</code>).
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Abas de exemplo por provedor */}
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#12151D] border border-[#222836] w-fit">
                {(
                  [
                    ['speechify', 'Speechify (Simba 3.5/3.2/3.0)'],
                    ['fish_audio', 'Fish Audio (s3-pro-free)'],
                    ['freetts', 'FreeTTS API (Neural + SRT)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSynthTab(id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      synthTab === id
                        ? 'bg-[#22293A] text-white'
                        : 'text-[#8B97AE] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <p className="text-xs text-[#9DA8BE]">{synthExamples[synthTab].subtitle}</p>

              <CodeBlock
                title={`Corpo JSON — POST /api/synthesize (${synthExamples[synthTab].title})`}
                language="json"
                code={synthExamples[synthTab].standardJson}
              />

              <CodeBlock
                title={`Exemplo cURL — ${synthExamples[synthTab].title}`}
                language="bash"
                code={synthExamples[synthTab].streamCurl}
              />
            </div>

            {/* Cabeçalhos de resposta */}
            <div className="bg-[#12151D] border border-[#222836] rounded-xl p-5 space-y-2.5 text-xs">
              <div className="font-semibold text-[#F1F4F9]">Cabeçalhos úteis retornados na resposta de áudio</div>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[#9DA8BE]">
                <li>
                  <code className="font-mono text-[#8EB0FF]">X-VoxAI-Provider</code>: provedor utilizado (<code className="font-mono">fish_audio</code>, <code className="font-mono">freetts</code> ou <code className="font-mono">speechify</code>).
                </li>
                <li>
                  <code className="font-mono text-[#8EB0FF]">X-VoxAI-Model</code>: modelo efetivo (<code className="font-mono">s3-pro-free</code>, <code className="font-mono">freetts-neural</code>, <code className="font-mono">simba-3.5</code>, etc.).
                </li>
                <li>
                  <code className="font-mono text-[#8EB0FF]">X-VoxAI-Cache</code>: <code className="font-mono">HIT</code>, <code className="font-mono">MISS</code> ou <code className="font-mono">COALESCED</code>.
                </li>
                <li>
                  <code className="font-mono text-[#8EB0FF]">X-VoxAI-Srt-Url</code> / <code className="font-mono text-[#8EB0FF]">X-VoxAI-File-Id</code>: caminho das legendas SRT (FreeTTS).
                </li>
                <li>
                  <code className="font-mono text-[#8EB0FF]">X-VoxAI-Billable-Chars</code>: contagem de caracteres faturáveis (Speechify).
                </li>
                <li>
                  <code className="font-mono text-[#8EB0FF]">Server-Timing</code>: métricas de latência do backend e do provedor.
                </li>
              </ul>
            </div>
          </section>
        )}

        {/* 5. Download de áudio e SRT */}
        {isSectionVisible('download-mp3') && (
          <section id="download-mp3" className="scroll-mt-6 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">5. Download de áudio e legendas SRT</h2>
              <p className="text-sm text-[#9DA8BE]">
                A resposta de sucesso entrega diretamente os bytes do áudio (<code className="font-mono">audio/mpeg</code>, <code className="font-mono">audio/wav</code>, <code className="font-mono">audio/ogg</code> ou <code className="font-mono">audio/aac</code>). Na FreeTTS API, as legendas sincronizadas ficam disponíveis em{' '}
                <code className="font-mono text-[#4ADE80]">GET /api/freetts/srt/&#123;fileId&#125;</code>.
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

        {/* 6. Reprodução de amostras */}
        {isSectionVisible('amostras') && (
          <section id="amostras" className="scroll-mt-6 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">6. Reprodução de amostras</h2>
              <p className="text-sm text-[#9DA8BE]">
                Cada item retornado por <code className="font-mono">GET /api/voices</code> expõe{' '}
                <code className="font-mono text-[#8EB0FF]">sample_audio_url</code> quando a voz possui áudio de demonstração (presente na Fish Audio e nas vozes oficiais da Speechify). Carregue sob demanda ao clicar em ouvir.
              </p>
            </div>

            <CodeBlock
              title="Reproduzir amostra sob demanda com HTML5 Audio"
              language="javascript"
              code={`const player = new Audio();
player.preload = 'none';

async function ouvirAmostra(provider = 'speechify', codigoIdioma = 'pt') {
  const res = await fetch(\`${baseUrl}/api/voices?provider=\${provider}&language=\${codigoIdioma}&page_size=5\`);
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

        {/* 7. Idiomas disponíveis */}
        {isSectionVisible('idiomas') && (
          <section id="idiomas" className="scroll-mt-6 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">7. Idiomas disponíveis por provedor</h2>
              <p className="text-sm text-[#9DA8BE]">
                Consulte <code className="font-mono text-[#4ADE80]">GET /api/voices/languages?provider=fish_audio|freetts|speechify</code> para listar dinamicamente os idiomas de cada biblioteca.
              </p>
            </div>

            <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#12151D] border border-[#222836] w-fit">
              {(
                [
                  ['speechify', 'Speechify (48 idiomas)'],
                  ['freetts', 'FreeTTS API'],
                  ['fish_audio', 'Fish Audio'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLangProvider(id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    langProvider === id
                      ? 'bg-[#22293A] text-white'
                      : 'text-[#8B97AE] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {loadingLangs ? (
              <div className="flex items-center gap-2 text-xs text-[#8B97AE] py-4">
                <Loader2 className="h-4 w-4 animate-spin text-[#4F7CFF]" />
                <span>Carregando idiomas descobertos na API...</span>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#222836] max-h-[360px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#12151D] border-b border-[#222836] text-[#8B97AE] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Idioma</th>
                      <th className="py-2.5 px-4 font-medium">Código</th>
                      <th className="py-2.5 px-4 font-medium">Exemplo de filtro</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1D2230] text-[#CBD5E8]">
                    {languages.map((lang) => {
                      const langRoute = `${baseUrl}/api/voices?provider=${langProvider}&language=${lang.code}`;
                      const key = `lang-${langProvider}-${lang.code}`;
                      return (
                        <tr key={lang.code}>
                          <td className="py-2.5 px-4 font-medium text-[#F1F4F9]">{lang.name}</td>
                          <td className="py-2.5 px-4 font-mono text-[#8EB0FF]">{lang.code}</td>
                          <td className="py-2.5 px-4 font-mono text-[#94A0B8]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                GET /api/voices?provider={langProvider}&language={lang.code}
                              </span>
                              <button
                                type="button"
                                onClick={() => triggerCopy(key, langRoute)}
                                title="Copiar URL completa deste idioma"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-sans text-[#94A0B8] hover:text-white hover:bg-[#1C2232] shrink-0"
                              >
                                {copiedKey === key ? (
                                  <>
                                    <Check className="h-3 w-3 text-[#22C55E]" />
                                    <span>Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copiar</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <CodeBlock
              title="Exemplos de consultas de idiomas por provedor"
              language="bash"
              code={`curl "${baseUrl}/api/voices/languages?provider=speechify"
curl "${baseUrl}/api/voices/languages?provider=freetts"
curl "${baseUrl}/api/voices/languages?provider=fish_audio"`}
            />
          </section>
        )}

        {/* 8. Endpoints e códigos HTTP */}
        {isSectionVisible('endpoints-http') && (
          <section id="endpoints-http" className="scroll-mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">8. Todas as rotas públicas e códigos HTTP</h2>
              <button
                type="button"
                onClick={() => triggerCopy('table-all-routes', buildAllRoutesText(baseUrl))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#161B27] border border-[#2B354B] hover:border-[#4F7CFF] text-xs font-medium text-[#DCE3F0] hover:text-white transition-colors"
              >
                {copiedKey === 'table-all-routes' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                    <span>Todas as rotas copiadas</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copiar todas as rotas</span>
                  </>
                )}
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#222836]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12151D] border-b border-[#222836] text-[#8B97AE]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Método</th>
                    <th className="py-3 px-4 font-medium">Endpoint</th>
                    <th className="py-3 px-4 font-medium">Finalidade</th>
                    <th className="py-3 px-4 font-medium text-right">Copiar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2230] text-[#CBD5E8]">
                  {PUBLIC_API_ROUTES.map((route) => {
                    const routeKey = `route-${route.method}-${route.path}`;
                    const fullUrl = `${baseUrl}${route.path}`;
                    const methodColor =
                      route.method === 'POST'
                        ? 'text-[#FCD34D]'
                        : route.method === 'DELETE'
                          ? 'text-[#F87171]'
                          : 'text-[#4ADE80]';
                    return (
                      <tr key={routeKey}>
                        <td className={`py-2.5 px-4 font-mono font-semibold ${methodColor}`}>
                          {route.method}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[#F1F4F9] whitespace-nowrap">
                          {route.path}
                        </td>
                        <td className="py-2.5 px-4">{route.description}</td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => triggerCopy(routeKey, `${route.method} ${fullUrl}`)}
                            title={`Copiar ${route.method} ${fullUrl}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#161B27] border border-[#252D40] text-[#94A0B8] hover:text-white hover:border-[#4F7CFF] transition-colors"
                          >
                            {copiedKey === routeKey ? (
                              <>
                                <Check className="h-3 w-3 text-[#22C55E]" />
                                <span className="text-[#4ADE80]">Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copiar rota</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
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
                    <td className="py-2.5 px-4 font-sans">JSON, legendas SRT ou arquivo binário de áudio retornado corretamente.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#FCD34D] font-semibold">400</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Requisição inválida</td>
                    <td className="py-2.5 px-4 font-sans">JSON malformado ou sintaxe incorreta no corpo da chamada.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#FCD34D] font-semibold">404</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Recurso não encontrado</td>
                    <td className="py-2.5 px-4 font-sans">Rota inexistente, voz não encontrada, SRT expirado ou item ausente no histórico.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#FCD34D] font-semibold">422</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Erro de validação</td>
                    <td className="py-2.5 px-4 font-sans">Texto vazio/acima do limite, modelo inválido ou descontinuado (<code className="font-mono">MODEL_RETIRED</code>), <code className="font-mono">voice_id</code> ou formato inválido.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#F87171] font-semibold">429</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Limite de requisições</td>
                    <td className="py-2.5 px-4 font-sans">Cota temporária do provedor escolhido atingida.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#F87171] font-semibold">500</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Erro interno</td>
                    <td className="py-2.5 px-4 font-sans">Falha inesperada ao processar a solicitação no servidor.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#F87171] font-semibold">502</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Erro ou indisponibilidade do provedor</td>
                    <td className="py-2.5 px-4 font-sans">Credencial do provedor ainda não configurada no servidor ou falha upstream.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#F87171] font-semibold">504</td>
                    <td className="py-2.5 px-4 font-sans text-[#F1F4F9]">Tempo limite excedido</td>
                    <td className="py-2.5 px-4 font-sans">A resposta do provedor ultrapassou o timeout configurado.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 9. Exemplos práticos */}
        {isSectionVisible('exemplos-praticos') && (
          <section id="exemplos-praticos" className="scroll-mt-6 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#F4F6FA]">9. Exemplos práticos de integração</h2>
              <p className="text-sm text-[#9DA8BE]">
                Trechos prontos apontando para as rotas reais deste servidor, permitindo escolher provedor e modelo dinamicamente sem expor chaves no cliente.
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

        {/* 10. Experimentar API */}
        {isSectionVisible('experimentar') && (
          <section id="experimentar" className="scroll-mt-6">
            <ApiPlayground />
          </section>
        )}
      </div>
    </div>
  );
}
