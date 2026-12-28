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
        'API pública de descoberta de vozes e geração de áudio natural integrada à Fish Audio (modelo gratuito s3-pro-free), à FreeTTS API (2.489+ vozes neurais com MP3, WAV, OGG e SRT) e à Speechify API (Simba 3.5, 3.2 e 3.0 em 48 idiomas com MP3, WAV, OGG, AAC, SSML e streaming real). Não exige autenticação dos consumidores nos endpoints públicos.',
    },
    servers: [
      {
        url: baseUrl,
        description: 'Servidor ativo do VoxAI Studio',
      },
    ],
    tags: [
      {
        name: 'Modelos e Provedores',
        description: 'Descoberta de provedores (fish_audio, freetts, speechify) e modelos disponíveis (s3-pro-free, freetts-neural, simba-3.5, simba-3.2, simba-3.0).',
      },
      {
        name: 'Vozes',
        description: 'Pesquisa, filtros por provedor/modelo/idioma/gênero/tags, paginação e idiomas disponíveis.',
      },
      {
        name: 'Síntese',
        description: `Geração de áudio (MP3, WAV, OGG, AAC) e streaming real nos provedores Fish Audio (${LOCKED_FISH_MODEL}), FreeTTS API e Speechify (Simba 3.5/3.2/3.0).`,
      },
      {
        name: 'Sistema',
        description: 'Disponibilidade do serviço e configurações públicas.',
      },
      {
        name: 'Histórico',
        description: 'Consulta e download de áudios gerados e armazenados localmente.',
      },
    ],
    paths: {
      '/api/models': {
        get: {
          tags: ['Modelos e Provedores'],
          summary: 'Listar provedores e modelos selecionáveis',
          description:
            'Retorna todos os provedores (fish_audio, freetts, speechify) e modelos disponíveis (s3-pro-free, freetts-neural, simba-3.5, simba-3.2, simba-3.0), com formatos suportados, limite de caracteres, suporte a streaming/SSML/SRT e exemplo pronto de requisição.',
          parameters: [
            {
              name: 'provider',
              in: 'query',
              required: false,
              description: 'Filtra os modelos de um provedor específico (fish_audio, freetts ou speechify).',
              schema: {
                type: 'string',
                enum: ['fish_audio', 'freetts', 'speechify'],
              },
              example: 'speechify',
            },
          ],
          responses: {
            '200': {
              description: 'Lista de provedores e modelos disponíveis retornada com sucesso.',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
      '/api/voices': {
        get: {
          tags: ['Vozes'],
          summary: 'Pesquisar e filtrar vozes por provedor e modelo',
          description:
            'Consulta o catálogo de vozes da Fish Audio (padrão), FreeTTS API (?provider=freetts) ou Speechify (?provider=speechify&model=simba-3.5|simba-3.2|simba-3.0) com busca textual, idioma, gênero, tags, autor, ordenação e paginação.',
          parameters: [
            {
              name: 'provider',
              in: 'query',
              required: false,
              description:
                'Provedor do catálogo de vozes: fish_audio (padrão), freetts (2.489+ vozes neurais) ou speechify (Simba 3.5/3.2/3.0).',
              schema: {
                type: 'string',
                enum: ['fish_audio', 'freetts', 'speechify'],
                default: 'fish_audio',
              },
              example: 'fish_audio',
            },
            {
              name: 'model',
              in: 'query',
              required: false,
              description: 'No provedor speechify, filtra vozes compatíveis com o modelo (simba-3.5, simba-3.2 ou simba-3.0).',
              schema: { type: 'string', enum: ['simba-3.5', 'simba-3.2', 'simba-3.0'] },
            },
            {
              name: 'free_only',
              in: 'query',
              required: false,
              description: 'No provedor freetts, retorna apenas vozes disponíveis no plano gratuito (RequiresPro=false).',
              schema: { type: 'boolean', default: false },
            },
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
          summary: 'Listar idiomas disponíveis por provedor',
          description:
            'Retorna a lista de idiomas disponíveis na biblioteca do provedor escolhido (fish_audio, freetts ou speechify).',
          parameters: [
            {
              name: 'provider',
              in: 'query',
              required: false,
              description: 'Provedor cujos idiomas devem ser listados: fish_audio (padrão), freetts ou speechify.',
              schema: {
                type: 'string',
                enum: ['fish_audio', 'freetts', 'speechify'],
                default: 'fish_audio',
              },
              example: 'speechify',
            },
          ],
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
          summary: 'Gerar áudio escolhendo provedor, modelo, voz e formato',
          description: `Sintetiza o texto fornecido no provedor escolhido via campo "provider": Fish Audio (modelo gratuito ${LOCKED_FISH_MODEL}, até ${MAX_TEXT_LENGTH} chars, tags inline como [excited] e [break]), FreeTTS API (2.489+ vozes neurais com MP3/WAV/OGG, rate, pitch e legendas SRT) ou Speechify API (modelos simba-3.5, simba-3.2 ou simba-3.0 com MP3/WAV/OGG/AAC, SSML e até 20.000 chars).`,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SynthesizeRequest' },
                examples: {
                  fishAudio: {
                    summary: 'Fish Audio (s3-pro-free)',
                    value: {
                      provider: 'fish_audio',
                      text: '[excited] Olá! Esta é uma demonstração com Fish Audio S3 Pro Free.',
                      voice_id: '933563129e564b19a115bedd57b7406a',
                      speed: 1.0,
                      mp3_bitrate: 128,
                    },
                  },
                  speechifySimba35: {
                    summary: 'Speechify (Simba 3.5 — Português)',
                    value: {
                      provider: 'speechify',
                      speechify_model: 'simba-3.5',
                      text: 'Olá! Áudio gerado com Speechify Simba 3.5 em português.',
                      voice_id: 'fabio-agent',
                      language: 'pt-BR',
                      audio_format: 'mp3',
                      mp3_bitrate: 128,
                    },
                  },
                  speechifySimba32: {
                    summary: 'Speechify (Simba 3.2 — Inglês)',
                    value: {
                      provider: 'speechify',
                      speechify_model: 'simba-3.2',
                      text: 'Hello! Expressive English speech using Speechify Simba 3.2.',
                      voice_id: 'harper_32',
                      language: 'en-US',
                      audio_format: 'mp3',
                    },
                  },
                  freettsNeural: {
                    summary: 'FreeTTS API (Vozes Neurais + SRT)',
                    value: {
                      provider: 'freetts',
                      text: 'Olá! Narração gerada pela FreeTTS API com controle de velocidade e tom.',
                      voice_id: 'pt-BR-FranciscaNeural',
                      output_format: 'mp3',
                      rate: '+0%',
                      pitch: '+0Hz',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Áudio binário gerado com sucesso (audio/mpeg, audio/wav, audio/ogg ou audio/aac).',
              headers: {
                'X-VoxAI-Provider': {
                  description: 'Provedor efetivamente utilizado (fish_audio, freetts ou speechify).',
                  schema: { type: 'string', example: 'speechify' },
                },
                'X-VoxAI-Model': {
                  description: 'Modelo efetivamente utilizado (s3-pro-free, freetts-neural, simba-3.5, simba-3.2 ou simba-3.0).',
                  schema: { type: 'string', example: 'simba-3.5' },
                },
                'X-VoxAI-Byte-Length': {
                  description: 'Tamanho do áudio gerado em bytes.',
                  schema: { type: 'string', example: '48210' },
                },
                'X-VoxAI-Cache': {
                  description: 'Status do cache em memória do servidor (HIT, MISS ou COALESCED).',
                  schema: { type: 'string', example: 'MISS' },
                },
                'X-VoxAI-Srt-Url': {
                  description: 'URL relativa para baixar legendas SRT sincronizadas (quando provider=freetts).',
                  schema: { type: 'string', example: '/api/freetts/srt/uuid' },
                },
              },
              content: {
                'audio/mpeg': {
                  schema: { type: 'string', format: 'binary' },
                },
                'audio/wav': {
                  schema: { type: 'string', format: 'binary' },
                },
                'audio/ogg': {
                  schema: { type: 'string', format: 'binary' },
                },
                'audio/aac': {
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
          summary: 'Gerar áudio em streaming progressivo (Fish Audio e Speechify)',
          description:
            'Encaminha blocos binários de áudio em tempo real assim que são gerados pela Fish Audio (s3-pro-free) ou pela Speechify API (simba-3.5, simba-3.2, simba-3.0 em MP3/OGG/AAC). Quando provider=freetts ou formato WAV na Speechify, realiza entrega compatível automaticamente.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SynthesizeRequest' },
                examples: {
                  fishStream: {
                    summary: 'Streaming Fish Audio (s3-pro-free)',
                    value: {
                      provider: 'fish_audio',
                      text: '[excited] Streaming de áudio em tempo real no VoxAI Studio!',
                      voice_id: '933563129e564b19a115bedd57b7406a',
                    },
                  },
                  speechifyStream: {
                    summary: 'Streaming Speechify (simba-3.5)',
                    value: {
                      provider: 'speechify',
                      speechify_model: 'simba-3.5',
                      text: 'Streaming progressivo com o modelo Simba 3.5 da Speechify.',
                      voice_id: 'fabio-agent',
                      language: 'pt-BR',
                      audio_format: 'mp3',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Fluxo chunked de bytes de áudio.',
              content: {
                'audio/mpeg': {
                  schema: { type: 'string', format: 'binary' },
                },
                'audio/ogg': {
                  schema: { type: 'string', format: 'binary' },
                },
                'audio/aac': {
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
      '/api/freetts/srt/{fileId}': {
        get: {
          tags: ['Síntese'],
          summary: 'Baixar legendas SRT sincronizadas (FreeTTS API)',
          description:
            'Retorna o arquivo de legendas SRT em nível de palavra gerado junto com o áudio na FreeTTS API (válido por 1 hora).',
          parameters: [
            {
              name: 'fileId',
              in: 'path',
              required: true,
              description: 'UUID retornado no cabeçalho X-VoxAI-File-Id após síntese com provider="freetts".',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: {
            '200': {
              description: 'Legendas SRT retornadas com sucesso.',
              content: { 'text/plain': { schema: { type: 'string' } } },
            },
            '404': {
              description: 'Legendas não encontradas ou expiradas.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
            },
            '422': {
              description: 'fileId inválido.',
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
              description: 'Arquivo de áudio retornado (MP3, WAV, OGG ou AAC conforme o formato gerado).',
              content: {
                'audio/mpeg': { schema: { type: 'string', format: 'binary' } },
                'audio/wav': { schema: { type: 'string', format: 'binary' } },
                'audio/ogg': { schema: { type: 'string', format: 'binary' } },
                'audio/aac': { schema: { type: 'string', format: 'binary' } },
              },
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
            provider: {
              type: 'string',
              enum: ['fish_audio', 'freetts', 'speechify'],
              default: 'fish_audio',
              description:
                'Provedor de síntese: fish_audio (s3-pro-free), freetts (FreeTTS API) ou speechify (Simba 3.5/3.2/3.0).',
            },
            text: {
              type: 'string',
              minLength: 1,
              maxLength: 20000,
              description:
                'Texto a ser convertido em áudio. Aceita tags entre colchetes no Fish Audio e SSML (<speak>...</speak>) na Speechify.',
              example: 'Olá! Esta é uma demonstração da API.',
            },
            voice_id: {
              type: 'string',
              description:
                'Identificador da voz (reference_id na Fish Audio, ShortName como pt-BR-FranciscaNeural na FreeTTS ou voice_id como fabio-agent na Speechify).',
              example: '933563129e564b19a115bedd57b7406a',
            },
            speechify_model: {
              type: 'string',
              enum: ['simba-3.5', 'simba-3.2', 'simba-3.0'],
              default: 'simba-3.5',
              description: 'Modelo Simba utilizado quando provider=speechify.',
            },
            language: {
              type: 'string',
              description: 'Idioma opcional (ex.: pt-BR, en-US, fr-FR) para orientar a pronúncia na Speechify API.',
              example: 'pt-BR',
            },
            audio_format: {
              type: 'string',
              enum: ['mp3', 'wav', 'ogg', 'aac'],
              default: 'mp3',
              description: 'Formato de áudio na Speechify API (mp3, wav, ogg ou aac).',
            },
            speed: {
              type: 'number',
              minimum: 0.5,
              maximum: 2.0,
              default: 1.0,
              description: 'Velocidade de fala entre 0.5x e 2.0x.',
            },
            rate: {
              type: 'string',
              description: 'Velocidade percentual opcional na FreeTTS API (-50% a +100%, ex.: +0%, +25%).',
              example: '+0%',
            },
            pitch: {
              type: 'string',
              description: 'Deslocamento de tom opcional na FreeTTS API (-20Hz a +20Hz, ex.: +0Hz, +5Hz).',
              example: '+0Hz',
            },
            output_format: {
              type: 'string',
              enum: ['mp3', 'mp3-hd', 'wav', 'ogg'],
              default: 'mp3',
              description: 'Formato de áudio na FreeTTS API (mp3, mp3-hd, wav ou ogg). Na Fish Audio utiliza sempre mp3.',
            },
            mp3_bitrate: {
              type: 'integer',
              enum: [64, 128, 192],
              default: 128,
              description: 'Taxa de bits do MP3 gerado em kbps (Fish Audio e Speechify).',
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
