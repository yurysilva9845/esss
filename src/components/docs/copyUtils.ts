export interface PublicRouteDef {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  description: string;
}

export const PUBLIC_API_ROUTES: PublicRouteDef[] = [
  {
    method: 'GET',
    path: '/api/models',
    description: 'Lista todos os provedores e modelos selecionáveis (aceita ?provider=fish_audio|freetts|speechify)',
  },
  {
    method: 'GET',
    path: '/api/voices',
    description: 'Busca vozes por provider, model, language, gender, age, style, tags, free_only, has_sample, sort_by e paginação',
  },
  {
    method: 'GET',
    path: '/api/voices/languages',
    description: 'Lista dinâmica de idiomas do provedor escolhido (?provider=fish_audio|freetts|speechify)',
  },
  {
    method: 'GET',
    path: '/api/voices/custom',
    description: 'Lista vozes personalizadas salvas no servidor',
  },
  {
    method: 'POST',
    path: '/api/voices',
    description: 'Salva uma voz personalizada (ID/referência) na biblioteca local',
  },
  {
    method: 'DELETE',
    path: '/api/voices/:id',
    description: 'Remove uma voz personalizada cadastrada',
  },
  {
    method: 'POST',
    path: '/api/synthesize',
    description: 'Gera áudio binário escolhendo provider, speechify_model, voice_id, idioma, formato e velocidade',
  },
  {
    method: 'POST',
    path: '/api/synthesize/stream',
    description: 'Transmite áudio em streaming progressivo (Fish Audio e Speechify)',
  },
  {
    method: 'GET',
    path: '/api/freetts/srt/:fileId',
    description: 'Baixa legendas SRT sincronizadas por palavra geradas pela FreeTTS API',
  },
  {
    method: 'GET',
    path: '/api/history',
    description: 'Lista áudios salvos no histórico recente',
  },
  {
    method: 'GET',
    path: '/api/history/:id/audio',
    description: 'Reproduz ou baixa (?download=1) um áudio salvo no histórico',
  },
  {
    method: 'DELETE',
    path: '/api/history/:id',
    description: 'Remove um item e seu arquivo do histórico',
  },
  {
    method: 'GET',
    path: '/api/health',
    description: 'Verifica disponibilidade do backend e status de credenciais de cada provedor',
  },
  {
    method: 'GET',
    path: '/api/config',
    description: 'Retorna provedores, modelos, formatos e limites públicos',
  },
  {
    method: 'GET',
    path: '/openapi.json',
    description: 'Especificação OpenAPI 3.1.0 completa (Swagger UI em /docs e ReDoc em /redoc)',
  },
];

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // tenta fallback via textarea abaixo
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function buildAllRoutesText(baseUrl: string): string {
  const header = `# VoxAI Studio API — Todas as Rotas\nBase URL: ${baseUrl}\n`;
  const lines = PUBLIC_API_ROUTES.map(
    (route) => `${route.method.padEnd(6)} ${baseUrl}${route.path}  — ${route.description}`
  );
  return `${header}\n${lines.join('\n')}\n`;
}

export function buildFullDocumentationMarkdown(baseUrl: string, apiVersion: string): string {
  const routesTable = PUBLIC_API_ROUTES.map(
    (r) => `| \`${r.method}\` | \`${baseUrl}${r.path}\` | ${r.description} |`
  ).join('\n');

  return `# VoxAI Studio API — Documentação Completa (v${apiVersion})

- **URL Base:** \`${baseUrl}\`
- **Swagger UI:** \`${baseUrl}/docs\`
- **ReDoc:** \`${baseUrl}/redoc\`
- **OpenAPI JSON:** \`${baseUrl}/openapi.json\`
- **Autenticação cliente:** Não exigida nos endpoints públicos (todas as credenciais ficam protegidas exclusivamente no backend).

---

## 1. Provedores e Modelos Selecionáveis (\`GET ${baseUrl}/api/models\`)

Consulte dinamicamente todos os modelos e provedores ativos com \`GET ${baseUrl}/api/models\` ou filtre com \`?provider=fish_audio|freetts|speechify\`.

| \`provider\` | Modelo | Idiomas | Formatos | Limite | Recursos |
| --- | --- | --- | --- | --- | --- |
| \`fish_audio\` | \`s3-pro-free\` | Multilíngue (PT, EN, ES, JA, ZH...) | \`mp3\` (64/128/192 kbps) | 5.000 chars | Streaming real, tags inline \`[excited]\`, \`[whispering]\`, \`[laughing]\`, \`[break]\` |
| \`freetts\` | \`freetts-neural\` | 140+ idiomas (2.489+ vozes) | \`mp3\`, \`mp3-hd\`, \`wav\`, \`ogg\` | 5.000 chars | Controle \`rate\` / \`pitch\` + legendas SRT sincronizadas |
| \`speechify\` | \`simba-3.5\` | 48 idiomas (PT-BR, PT-PT, EN, ES...) | \`mp3\`, \`wav\`, \`ogg\`, \`aac\` | 20.000 chars | Recomendado, SSML (\`<speak>\`, \`<break>\`, \`<prosody>\`), streaming real |
| \`speechify\` | \`simba-3.2\` | Inglês (en-US, en-GB) | \`mp3\`, \`wav\`, \`ogg\`, \`aac\` | 20.000 chars | Inglês expressivo, SSML, streaming real |
| \`speechify\` | \`simba-3.0\` | 6 idiomas (en, de-DE, es, fr, it, pt-BR) | \`mp3\`, \`wav\`, \`ogg\`, \`aac\` | 20.000 chars | SSML, streaming real |

---

## 2. Todas as Rotas Públicas

| Método | URL Completa | Finalidade |
| --- | --- | --- |
${routesTable}

---

## 3. Busca de Vozes (\`GET ${baseUrl}/api/voices\`)

Parâmetros de query suportados:
- \`provider\`: \`fish_audio\` (padrão) | \`freetts\` | \`speechify\`
- \`model\`: \`simba-3.5\` | \`simba-3.2\` | \`simba-3.0\` (para \`provider=speechify\`)
- \`free_only\`: \`true\` | \`false\` (para \`provider=freetts\`, filtra vozes gratuitas)
- \`search\`: busca por nome, descrição, voice_id ou palavra-chave
- \`language\`: código ISO/BCP-47 (\`pt\`, \`pt-BR\`, \`en\`, \`es\`, \`fr\`, \`de\`, \`ja\`, \`zh\`, etc.)
- \`gender\`: \`female\` | \`male\` | \`neutral\`
- \`age\`: \`young\` | \`middle-aged\` | \`old\`
- \`style\`: \`narration\`, \`advertisement\`, \`conversational\`, \`storytelling\`, \`gaming\`, \`calm\`, \`deep\`, etc.
- \`tags\`: tags separadas por vírgula (ex.: \`narration,calm\`)
- \`author\`: nome do criador
- \`has_sample\`: \`true\` para retornar apenas vozes com prévia (\`sample_audio_url\`)
- \`sort_by\`: \`task_count\` | \`score\` | \`created_at\` | \`like_count\`
- \`page\` (padrão \`1\`) e \`page_size\` (1 a 100, padrão \`20\`)

### Exemplos cURL — Busca de vozes e idiomas
\`\`\`bash
# Listar provedores e modelos
curl "${baseUrl}/api/models"

# Speechify: vozes em português para Simba 3.5
curl "${baseUrl}/api/voices?provider=speechify&model=simba-3.5&language=pt"

# Speechify: vozes em inglês para Simba 3.2
curl "${baseUrl}/api/voices?provider=speechify&model=simba-3.2&page_size=20"

# FreeTTS API: vozes gratuitas em português
curl "${baseUrl}/api/voices?provider=freetts&free_only=true&language=pt"

# Fish Audio: vozes femininas em português ordenadas por uso
curl "${baseUrl}/api/voices?provider=fish_audio&language=pt&gender=female&sort_by=task_count"

# Listar idiomas disponíveis de cada provedor
curl "${baseUrl}/api/voices/languages?provider=speechify"
curl "${baseUrl}/api/voices/languages?provider=freetts"
curl "${baseUrl}/api/voices/languages?provider=fish_audio"
\`\`\`

---

## 4. Geração de Voz (\`POST ${baseUrl}/api/synthesize\` e \`POST ${baseUrl}/api/synthesize/stream\`)

Campos JSON aceitos:
- \`provider\`: \`fish_audio\` (padrão) | \`freetts\` | \`speechify\`
- \`text\` (obrigatório): texto a sintetizar (aceita \`[excited]\`/\`[break]\` na Fish Audio e SSML \`<speak>...</speak>\` na Speechify)
- \`voice_id\`: ID da voz obtido em \`GET /api/voices\` (ex.: \`fabio-agent\`, \`pt-BR-FranciscaNeural\`, \`933563129e564b19a115bedd57b7406a\`)
- \`speechify_model\`: \`simba-3.5\` (padrão) | \`simba-3.2\` | \`simba-3.0\` (somente \`provider=speechify\`)
- \`language\`: código opcional BCP-47 (ex.: \`pt-BR\`, \`en-US\`) para orientar pronúncia na Speechify
- \`audio_format\`: \`mp3\` | \`wav\` | \`ogg\` | \`aac\` (Speechify; streaming suporta mp3/ogg/aac)
- \`output_format\`: \`mp3\` | \`mp3-hd\` | \`wav\` | \`ogg\` (FreeTTS)
- \`mp3_bitrate\`: \`64\` | \`128\` | \`192\` (Fish Audio e Speechify MP3)
- \`speed\`: \`0.5\` a \`2.0\` (padrão \`1.0\`)
- \`rate\` (\`-50%\` a \`+100%\`) e \`pitch\` (\`-20Hz\` a \`+20Hz\`) (FreeTTS)
- \`saveToHistory\`: \`true\` (padrão) ou \`false\`

Cabeçalhos retornados na resposta de áudio:
- \`X-VoxAI-Provider\`: provedor utilizado
- \`X-VoxAI-Model\`: modelo efetivo utilizado
- \`X-VoxAI-Cache\`: \`HIT\` | \`MISS\` | \`COALESCED\`
- \`X-VoxAI-Byte-Length\`: tamanho do áudio em bytes
- \`X-VoxAI-File-Id\` e \`X-VoxAI-Srt-Url\`: identificador e rota das legendas SRT (FreeTTS)
- \`X-VoxAI-Billable-Chars\`: caracteres faturáveis (Speechify)
- \`Server-Timing\`: tempos de processamento e rede

### Exemplos cURL — Síntese em cada provedor
\`\`\`bash
# 1. Speechify (Simba 3.5 — Português + SSML)
curl -X POST "${baseUrl}/api/synthesize" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "speechify",
    "speechify_model": "simba-3.5",
    "voice_id": "fabio-agent",
    "language": "pt-BR",
    "audio_format": "mp3",
    "mp3_bitrate": 128,
    "text": "<speak>Olá! <break time=\\"500ms\\"/> Narração com Speechify Simba 3.5.</speak>"
  }' \\
  --output speechify-simba35.mp3

# 2. Speechify (Streaming real)
curl -X POST "${baseUrl}/api/synthesize/stream" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "speechify",
    "speechify_model": "simba-3.5",
    "voice_id": "fabio-agent",
    "audio_format": "mp3",
    "text": "Streaming progressivo em tempo real."
  }' \\
  --output speechify-stream.mp3

# 3. Fish Audio (s3-pro-free)
curl -X POST "${baseUrl}/api/synthesize" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "fish_audio",
    "voice_id": "933563129e564b19a115bedd57b7406a",
    "speed": 1.0,
    "mp3_bitrate": 128,
    "text": "[excited] Olá! Narração com Fish Audio S3 Pro Free."
  }' \\
  --output fish-audio.mp3

# 4. FreeTTS API (Voz neural + controle de rate/pitch + legendas SRT)
curl -i -X POST "${baseUrl}/api/synthesize" \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "freetts",
    "voice_id": "pt-BR-FranciscaNeural",
    "output_format": "mp3",
    "rate": "+0%",
    "pitch": "+0Hz",
    "text": "Olá! Narração pela FreeTTS API com legendas SRT."
  }' \\
  --output freetts-audio.mp3

# Baixar legendas SRT usando o UUID retornado em X-VoxAI-File-Id
curl "${baseUrl}/api/freetts/srt/SEU_FILE_ID" --output legendas.srt
\`\`\`

---

## 5. Códigos HTTP

- \`200\`: Sucesso (JSON, legendas SRT ou áudio binário)
- \`400\`: JSON malformado ou sintaxe incorreta
- \`404\`: Rota, voz, legenda SRT ou áudio do histórico não encontrado
- \`422\`: Erro de validação (texto vazio/acima do limite, modelo inválido ou \`MODEL_RETIRED\`, \`voice_id\` ou formato inválido)
- \`429\`: Limite de taxa do provedor atingido
- \`500\`: Erro interno do servidor
- \`502\`: Credencial do provedor não configurada no servidor ou falha upstream
- \`504\`: Tempo limite excedido na comunicação com o provedor
`;
}
