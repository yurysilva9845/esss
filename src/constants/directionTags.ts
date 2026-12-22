import type { DirectionTag } from '../types/voxai';

export const DIRECTION_TAGS: DirectionTag[] = [
  {
    tag: '[excited]',
    label: 'Empolgado',
    description: 'Adiciona energia e entusiasmo à fala.',
    example: '[excited] Estou muito feliz!',
  },
  {
    tag: '[whispering]',
    label: 'Sussurrando',
    description: 'Fala baixa, íntima e suave.',
    example: '[whispering] Não conte esse segredo.',
  },
  {
    tag: '[laughing]',
    label: 'Rindo',
    description: 'Insere tom descontraído com risada.',
    example: '[laughing] Isso foi engraçado!',
  },
  {
    tag: '[sad]',
    label: 'Triste',
    description: 'Entonação melancólica e contida.',
    example: '[sad] Sinto muito.',
  },
  {
    tag: '[angry]',
    label: 'Irritado',
    description: 'Entonação firme e intensa.',
    example: '[angry] Eu avisei!',
  },
  {
    tag: '[break]',
    label: 'Pausa',
    description: 'Insere uma pausa dramática antes da frase seguinte.',
    example: '[break] Uma pausa antes de continuar.',
  },
];

export const SAMPLE_SCRIPTS = [
  {
    label: 'Teste padrão',
    text: 'Olá! Este é um teste de voz do VoxAI Studio utilizando a API oficial da Fish Audio com o modelo gratuito S3 Pro Free.',
  },
  {
    label: 'Roteiro com emoções',
    text: '[excited] Bem-vindo ao VoxAI Studio! [break] Agora você pode dirigir a entonação diretamente no texto. [whispering] Até mesmo um sussurro soa natural. [laughing] Incrível, não é?',
  },
  {
    label: 'Narração comercial',
    text: 'Transforme seus roteiros em locuções naturais em segundos. [break] [excited] Experimente hoje com o modelo gratuito Fish Audio S3 Pro Free!',
  },
];

export const DEFAULT_VOICE_TEST_TEXT =
  'Olá! Esta é uma demonstração desta voz no VoxAI Studio com Fish Audio S3 Pro Free.';
