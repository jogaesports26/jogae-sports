/** Descrição das ferramentas que a IA pode pedir. */
export type ToolDefinition = {
  name: string;
  description: string;
  parameters: object;
};

export const AVAILABILITY_TOOL = {
  name: 'consultar_horarios_livres',
  description:
    'Consulta, em tempo real, os horários livres das quadras do estabelecimento em um dia (de hoje até 7 dias à frente). Use sempre que a pessoa perguntar se há horário, disponibilidade, "tem vaga", "dá para jogar" em um dia ou horário.',
  parameters: {
    type: 'object',
    properties: {
      data: {
        type: 'string',
        description:
          'Dia no formato AAAA-MM-DD (use a data de hoje informada no contexto para "hoje", "amanhã", "sábado" etc.).',
      },
      esporte: {
        type: 'string',
        description:
          'Opcional: esporte para filtrar as quadras (ex.: "beach tennis", "futevôlei").',
      },
    },
    required: ['data'],
  },
};

export const PRICE_TOOL = {
  name: 'calcular_preco',
  description:
    'Calcula o valor exato de um período (soma as faixas de preço) e diz se está livre. Use SEMPRE que perguntarem quanto fica ou quanto custa jogar em um dia e horário, principalmente por mais de uma hora.',
  parameters: {
    type: 'object',
    properties: {
      data: { type: 'string', description: 'Dia no formato AAAA-MM-DD.' },
      inicio: {
        type: 'string',
        description: 'Horário de início no formato HH:MM (ex.: "16:00").',
      },
      duracao_minutos: {
        type: 'integer',
        description: 'Duração em minutos (use 60 se a pessoa não disser).',
      },
      esporte: {
        type: 'string',
        description: 'Opcional: esporte ou nome da quadra.',
      },
    },
    required: ['data', 'inicio', 'duracao_minutos'],
  },
};

export const WEATHER_TOOL = {
  name: 'consultar_previsao_tempo',
  description:
    'Consulta a previsão do tempo (API Open-Meteo, por hora, até 7 dias) para a região da arena. Use quando perguntarem sobre chuva, vento, calor, sol ou se o tempo está bom para jogar em um dia ou horário.',
  parameters: {
    type: 'object',
    properties: {
      data: {
        type: 'string',
        description:
          'Dia no formato AAAA-MM-DD (use a data de hoje informada no contexto).',
      },
      hora: {
        type: 'integer',
        description:
          'Opcional: hora cheia (0 a 23) para detalhar um horário específico.',
      },
    },
    required: ['data'],
  },
};
