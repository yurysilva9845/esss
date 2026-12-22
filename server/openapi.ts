import { LOCKED_FISH_MODEL, MAX_TEXT_LENGTH } from './fishAudio.ts';

export const API_VERSION = '2.0.0';

/**
 * Gera dinamicamente o esquema OpenAPI 3.1.0 atualizado com os endpoints reais do VoxAI Studio.
 * Regra de segurança (§11.12): Nunca expõe chaves, variáveis internas de credenciais ou exige autenticação dos consumidores.
 */
export function buildOpenApiSpec(baseUrl: string): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'VoxAI Studio API',
      version: API_VERSION,
      description:
        'API pública de descoberta de vozes e geração de áudio MP3 natural integrada à Fish Audio utilizando exclusivamente o modelo gratuito s3-pro-free. Não exige autenticação ou tokens para os endpoints públicos.',
    },
    servers: [
      {
        url: baseUrl,
        description: 'Servidor ativo do VoxAI Studio',
      },
    ],
    tags: [
      {
        name: 'Vozes',
        description: 'Pesquisa, filtros, paginação e idiomas disponíveis na biblioteca real da Fish Audio.',
      },
      {
        name: 'Síntese',
        description: `Geração de áudio MP3 natural com o modelo gratuito ${LOCKED_FISH_MODEL}.`,
      },
      {
        name: 'Sistema',
        description: 'Disponibilidade do serviço e configurações públicas.',
      },
      {
        name: 'Histórico',
        description: 'Consulta e download de áudios MP3 gerados e armazenados localmente.',
      },
    ],
    paths: {
      '/api/voices': {
        get: {
          tags: ['Vozes'],
          summary: 'Pesquisar e filtrar vozes da biblioteca Fish Audio',
          description:
            'Consulta em tempo real a biblioteca pública da Fish Audio com suporte a busca textual, idioma, gênero, tags, autor, ordenação e paginação com cache no servidor.',
          parameters: [
            {
              name: 'search',
              in: 'query',
              required: false,
              description: 'Pesquisa por nome, descrição ou palavra-chave.',
              schema: { type: 'string', maxLength: 150 },
              example: 'narração',
            },
            {
              name: 'language',
              in: 'query',
              required: false,
              description: 'Código ISO de idioma (ex.: pt, en, es, fr, de, it, ru, ja, zh, ko).',
              schema: { type: 'string' },
              example: 'pt',
            },
            {
              name: 'page',
              in: 'query',
              required: false,
              description: 'Número da página (inicia em 1).',
              schema: { type: 'integer', minimum: 1, default: 1 },
              example: 1,
            },
            {
              name: 'page_size',
              in: 'query',
              required: false,
              description: 'Quantidade de vozes por página (1 a 100, padrão 20).',
              schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
              example: 20,
            },
            {
              name: 'gender',
              in: 'query',
              required: false,
              description: 'Filtro de sexo / gênero vocal (female, male ou neutral).',
              schema: { type: 'string', enum: ['female', 'male', 'neutral'] },
              example: 'female',
            },
            {
              name: 'age',
              in: 'query',
              required: false,
              description: 'Filtro de faixa etária vocal (young, middle-aged ou old).',
              schema: { type: 'string', enum: ['young', 'middle-aged', 'old'] },
              example: 'young',
            },
            {
              name: 'style',
              in: 'query',
              required: false,
              description: 'Filtro de estilo ou uso vocal (ex.: narration, advertisement, conversational, storytelling, gaming, calm, energetic, deep, soft, professional).',
              schema: { type: 'string' },
              example: 'narration',
            },
            {
              name: 'tags',
              in: 'query',
              required: false,
              description: 'Características vocais separadas por vírgula (ex.: narration,calm,deep).',
              schema: { type: 'string' },
              example: 'narration,calm',
            },
            {
              name: 'author',
              in: 'query',
              required: false,
              description: 'Filtra vozes pelo nome do autor/criador nos resultados carregados.',
              schema: { type: 'string', maxLength: 100 },
            },
            {
              name: 'has_sample',
              in: 'query',
              required: false,
              description: 'Quando true, retorna apenas vozes que possuem áudio de demonstração disponível.',
              schema: { type: 'boolean', default: false },
            },
            {
              name: 'sort_by',
              in: 'query',
              required: false,
              description:
                'Critério de ordenação. Nativos na Fish Audio: task_count (mais populares), score (mais relevantes) e created_at (mais recentes). like_count ordena complementarmente os resultados da página.',
              schema: {
                type: 'string',
                enum: ['task_count', 'score', 'created_at', 'like_count'],
                default: 'task_count',
              },
              example: 'task_count',
            },
          ],
          responses: {
            '200': {
              description: 'Lista paginada de vozes retornada com sucesso.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/VoicesSearchResponse' },
                },
              },
            },
            '400': {
              description: 'Requisição inválida.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '422': {
              description: 'Erro de validação nos parâmetros da consulta.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '429': {
              description: 'Limite de requisições atingido no provedor.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '502': {
              description: 'Erro de comunicação com o provedor Fish Audio.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '504': {
              description: 'Tempo limite excedido ao aguardar o provedor.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
          },
        },
      },
      '/api/voices/languages': {
        get: {
          tags: ['Vozes'],
          summary: 'Listar idiomas disponíveis na biblioteca',
          description:
            'Retorna a lista de idiomas identificados dinamicamente na biblioteca da Fish Audio junto aos principais códigos suportados.',
          responses: {
            '200': {
              description: 'Lista de idiomas retornada com sucesso.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      languages: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            code: { type: 'string', example: 'pt' },
                            name: { type: 'string', example: 'Português' },
                            discovered: { type: 'boolean', example: true },
                          },
                        },
                      },
                      featured_codes: { type: 'array', items: { type: 'string' } },
                      discovered_from_api: { type: 'boolean' },
                      provider: { type: 'string', example: 'Fish Audio' },
                    },
                  },
                },
              },
            },
            '500': {
              description: 'Erro interno do servidor.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
          },
        },
      },
      '/api/synthesize': {
        post: {
          tags: ['Síntese'],
          summary: 'Gerar áudio MP3 a partir de texto e voz',
          description: `Sintetiza o texto fornecido em áudio MP3 utilizando exclusivamente o modelo gratuito ${LOCKED_FISH_MODEL} da Fish Audio. Suporta tags inline de direção como [excited], [whispering], [laughing], [sad], [angry] e [break]. Limite de ${MAX_TEXT_LENGTH} caracteres por requisição.`,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SynthesizeRequest' },
                example: {
                  text: 'Olá! Esta é uma demonstração da API do VoxAI Studio.',
                  voice_id: '933563129e564b19a115bedd57b7406a',
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Áudio MP3 binário gerado com sucesso.',
              headers: {
                'X-VoxAI-Model': {
                  description: 'Modelo efetivamente utilizado (sempre s3-pro-free).',
                  schema: { type: 'string', example: 's3-pro-free' },
                },
                'X-VoxAI-Byte-Length': {
                  description: 'Tamanho do áudio MP3 em bytes.',
                  schema: { type: 'string', example: '48210' },
                },
              },
              content: {
                'audio/mpeg': {
                  schema: { type: 'string', format: 'binary' },
                },
              },
            },
            '400': {
              description: 'Requisição malformada ou rejeitada pelo provedor.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '404': {
              description: 'Identificador de voz não encontrado no provedor.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '422': {
              description: 'Erro de validação no texto, voice_id, velocidade ou bitrate.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '429': {
              description: 'Limite de requisições do modelo gratuito s3-pro-free atingido.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '500': {
              description: 'Erro interno do servidor.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '502': {
              description: 'Erro ou indisponibilidade do provedor de síntese.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '504': {
              description: 'Tempo limite excedido durante a síntese de voz.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
          },
        },
      },
      '/api/synthesize/stream': {
        post: {
          tags: ['Síntese'],
          summary: 'Gerar áudio MP3 em streaming contínuo',
          description:
            'Encaminha blocos binários de áudio MP3 em tempo real assim que são gerados pelo modelo gratuito s3-pro-free.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SynthesizeRequest' },
                example: {
                  text: '[excited] Streaming de áudio em tempo real no VoxAI Studio!',
                  voice_id: '933563129e564b19a115bedd57b7406a',
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Fluxo chunked de bytes MP3.',
              content: {
                'audio/mpeg': {
                  schema: { type: 'string', format: 'binary' },
                },
              },
            },
            '400': {
              description: 'Requisição inválida.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '422': {
              description: 'Erro de validação.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '429': {
              description: 'Limite de requisições atingido.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '502': {
              description: 'Erro do provedor.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '504': {
              description: 'Tempo limite excedido.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
          },
        },
      },
      '/api/health': {
        get: {
          tags: ['Sistema'],
          summary: 'Verificar saúde do serviço',
          description:
            'Retorna o estado operacional do backend e confirma o modelo ativo sem executar síntese de áudio.',
          responses: {
            '200': {
              description: 'Serviço operacional.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/HealthResponse' },
                },
              },
            },
          },
        },
      },
      '/api/config': {
        get: {
          tags: ['Sistema'],
          summary: 'Obter configurações públicas do serviço',
          description:
            'Informa modelo ativo, formatos suportados, faixa de velocidade e limite de caracteres.',
          responses: {
            '200': {
              description: 'Configurações públicas retornadas com sucesso.',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
          },
        },
      },
      '/api/history': {
        get: {
          tags: ['Histórico'],
          summary: 'Listar áudios salvos no histórico',
          responses: {
            '200': {
              description: 'Lista de gerações salvas.',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
          },
        },
      },
      '/api/history/{id}/audio': {
        get: {
          tags: ['Histórico'],
          summary: 'Reproduzir ou baixar um MP3 do histórico',
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
            {
              name: 'download',
              in: 'query',
              required: false,
              description: 'Informe 1 para forçar download como anexo MP3.',
              schema: { type: 'string', enum: ['1'] },
            },
          ],
          responses: {
            '200': {
              description: 'Arquivo MP3 retornado.',
              content: { 'audio/mpeg': { schema: { type: 'string', format: 'binary' } } },
            },
            '404': {
              description: 'Áudio não encontrado.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        SynthesizeRequest: {
          type: 'object',
          required: ['text'],
          properties: {
            text: {
              type: 'string',
              minLength: 1,
              maxLength: MAX_TEXT_LENGTH,
              description: 'Texto a ser convertido em áudio. Aceita tags de emoção entre colchetes.',
              example: 'Olá! Esta é uma demonstração da API.',
            },
            voice_id: {
              type: 'string',
              description: 'Identificador real da voz selecionada na biblioteca Fish Audio.',
              example: '933563129e564b19a115bedd57b7406a',
            },
            speed: {
              type: 'number',
              minimum: 0.5,
              maximum: 2.0,
              default: 1.0,
              description: 'Velocidade de fala entre 0.5x e 2.0x.',
            },
            mp3_bitrate: {
              type: 'integer',
              enum: [64, 128, 192],
              default: 128,
              description: 'Taxa de bits do MP3 gerado em kbps.',
            },
            saveToHistory: {
              type: 'boolean',
              default: true,
              description: 'Define se o áudio gerado será mantido no histórico local.',
            },
          },
        },
        VoiceItem: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            voice_id: { type: 'string' },
            reference_id: { type: 'string' },
            name: { type: 'string' },
            description: { type: 'string' },
            avatar: { type: ['string', 'null'] },
            languages: { type: 'array', items: { type: 'string' } },
            gender: { type: ['string', 'null'], enum: ['female', 'male', 'neutral', null] },
            tags: { type: 'array', items: { type: 'string' } },
            author: {
              type: ['object', 'null'],
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                avatar: { type: ['string', 'null'] },
              },
            },
            like_count: { type: 'integer' },
            task_count: { type: 'integer' },
            sample_audio_url: { type: ['string', 'null'] },
            sample_text: { type: ['string', 'null'] },
          },
        },
        VoicesSearchResponse: {
          type: 'object',
          properties: {
            items: { type: 'array', items: { $ref: '#/components/schemas/VoiceItem' } },
            pagination: {
              type: 'object',
              properties: {
                page: { type: 'integer', example: 1 },
                page_size: { type: 'integer', example: 20 },
                returned: { type: 'integer', example: 20 },
                total: { type: ['integer', 'null'], example: 1000 },
                total_is_exact: { type: 'boolean', example: false },
                has_more: { type: 'boolean', example: true },
              },
            },
            available_languages: { type: 'array', items: { type: 'object' } },
            meta: { type: 'object' },
          },
        },
        HealthResponse: {
          type: 'object',
          properties: {
            status: { type: 'string', example: 'ok' },
            service: { type: 'string', example: 'VoxAI Studio Backend' },
            version: { type: 'string', example: API_VERSION },
            provider: { type: 'string', example: 'Fish Audio' },
            model: { type: 'string', example: LOCKED_FISH_MODEL },
            externalApi: { type: 'boolean', example: true },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
        ApiError: {
          type: 'object',
          properties: {
            error: { type: 'string', example: 'Digite um texto antes de gerar o áudio.' },
            code: { type: 'string', example: 'VALIDATION_ERROR' },
            status: { type: 'integer', example: 422 },
            details: { type: 'string' },
          },
        },
      },
    },
  };
}

export function renderSwaggerHtml(): string {
  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>VoxAI Studio API — Swagger UI (/docs)</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css" />
    <style>
      body { margin: 0; background: #0b0d11; color: #f1f4f9; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      .vox-top { display: flex; align-items: center; justify-content: space-between; padding: 14px 24px; background: #10131a; border-bottom: 1px solid #202533; }
      .vox-brand { font-weight: 700; font-size: 16px; color: #f4f6fa; text-decoration: none; }
      .vox-links { display: flex; gap: 18px; align-items: center; font-size: 13px; }
      .vox-links a { color: #94a0b8; text-decoration: none; }
      .vox-links a:hover { color: #ffffff; }
      .swagger-ui { max-width: 1200px; margin: 24px auto; padding: 0 20px 48px; }
      .swagger-ui .topbar { display: none; }
      .swagger-ui, .swagger-ui .info .title, .swagger-ui .opblock-tag, .swagger-ui .opblock-summary-description, .swagger-ui table thead tr th, .swagger-ui .parameter__name, .swagger-ui .response-col_status { color: #e2e8f5; }
      .swagger-ui .info p, .swagger-ui .info li, .swagger-ui .parameter__type, .swagger-ui .response-col_description { color: #9aa7bf; }
      .swagger-ui .scheme-container, .swagger-ui .opblock-section-header, .swagger-ui .responses-inner, .swagger-ui section.models { background: #12151d; border-color: #222836; }
      .swagger-ui .opblock { background: #12151d; border-color: #262d3d; }
      .swagger-ui input[type=text], .swagger-ui textarea, .swagger-ui select { background: #171b26; color: #f4f6fa; border: 1px solid #2a3142; }
    </style>
  </head>
  <body>
    <header class="vox-top">
      <a class="vox-brand" href="/">VoxAI Studio</a>
      <nav class="vox-links">
        <a href="/documentation">Documentação Visual</a>
        <a href="/docs" style="color:#7aa0ff;">Swagger UI</a>
        <a href="/redoc">ReDoc</a>
        <a href="/openapi.json">OpenAPI JSON</a>
      </nav>
    </header>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js" crossorigin></script>
    <script>
      window.onload = function () {
        window.SwaggerUIBundle({
          url: '/openapi.json',
          dom_id: '#swagger-ui',
          deepLinking: true,
          displayRequestDuration: true,
          defaultModelsExpandDepth: 1
        });
      };
    </script>
  </body>
</html>`;
}

export function renderRedocHtml(): string {
  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>VoxAI Studio API — ReDoc (/redoc)</title>
    <style>
      body { margin: 0; background: #0b0d11; color: #f1f4f9; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      .vox-top { display: flex; align-items: center; justify-content: space-between; padding: 14px 24px; background: #10131a; border-bottom: 1px solid #202533; position: sticky; top: 0; z-index: 100; }
      .vox-brand { font-weight: 700; font-size: 16px; color: #f4f6fa; text-decoration: none; }
      .vox-links { display: flex; gap: 18px; align-items: center; font-size: 13px; }
      .vox-links a { color: #94a0b8; text-decoration: none; }
      .vox-links a:hover { color: #ffffff; }
    </style>
  </head>
  <body>
    <header class="vox-top">
      <a class="vox-brand" href="/">VoxAI Studio</a>
      <nav class="vox-links">
        <a href="/documentation">Documentação Visual</a>
        <a href="/docs">Swagger UI</a>
        <a href="/redoc" style="color:#7aa0ff;">ReDoc</a>
        <a href="/openapi.json">OpenAPI JSON</a>
      </nav>
    </header>
    <redoc spec-url="/openapi.json" hide-download-button="false"></redoc>
    <script src="https://cdn.redoc.ly/redoc/latest/bundles/redoc.standalone.js"></script>
  </body>
</html>`;
}
