import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { AttemptLimiter } from '../../shared/rate-limit/attempt-limiter';
import { StoreContextService } from './context/store-context.service';
import { SendMessageDto } from './dto/send-message.dto';
import { SYSTEM_PROMPT } from './prompt/system-prompt';
import { environmentContext, todayContext } from './prompt/runtime-context';
import { ANTHROPIC_MODEL, askAnthropic } from './providers/anthropic';
import type { Conversation } from './providers/conversation';
import { askOpenAi, openAiModel } from './providers/openai';
import { AssistantToolsService } from './tools/assistant-tools.service';

const MAX_HISTORY_MESSAGES = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

function readLimit(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Recebe a mensagem, monta o contexto, escolhe o provedor e trata as falhas. */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private readonly client: Anthropic | null;
  // A API da Anthropic é paga por uso e o endpoint é público: teto diário por IP e global.
  private readonly perIpDaily = new AttemptLimiter(
    readLimit('CHAT_DAILY_LIMIT_PER_IP', 30),
    DAY_MS,
  );
  private readonly globalDaily = new AttemptLimiter(
    readLimit('CHAT_DAILY_LIMIT_GLOBAL', 500),
    DAY_MS,
  );

  constructor(
    private readonly storeContext: StoreContextService,
    private readonly tools: AssistantToolsService,
  ) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    this.client = apiKey ? new Anthropic({ apiKey }) : null;
  }

  // OpenAI tem prioridade quando OPENAI_API_KEY existe; sem ela, vale a Anthropic.
  private get openAiKey(): string | undefined {
    return process.env.OPENAI_API_KEY || undefined;
  }

  private async conversation(dto: SendMessageDto): Promise<Conversation> {
    const system =
      SYSTEM_PROMPT +
      (this.openAiKey
        ? environmentContext('OpenAI', openAiModel())
        : environmentContext('Anthropic', ANTHROPIC_MODEL)) +
      todayContext() +
      (await this.storeContext.describe(dto.slug));
    return {
      system,
      history: (dto.history ?? []).slice(-MAX_HISTORY_MESSAGES),
      message: dto.message,
      definitions: this.tools.definitions(dto.slug),
      runTool: (name, args) => this.tools.run(dto.slug, name, args),
    };
  }

  async sendMessage(dto: SendMessageDto, ip = 'unknown') {
    if (!this.client && !this.openAiKey) {
      // Sem chave de IA (OPENAI_API_KEY ou ANTHROPIC_API_KEY configurada ainda (ver card "Integração com IA
      // Generativa + Chatbot Inteligente" do Trello) — degrada de forma
      // previsível em vez de dar 500, mesmo padrão do OTP/e-mail em dev.
      return {
        reply:
          'O assistente virtual ainda não foi configurado nesse ambiente. Fale direto com o estabelecimento pelo telefone de contato da quadra.',
        configured: false,
      };
    }

    if (!this.perIpDaily.hit(ip) || !this.globalDaily.hit('global')) {
      throw new HttpException(
        'Limite diário do assistente atingido. Fale direto com o estabelecimento ou tente amanhã.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const conversation = await this.conversation(dto);

    const openAiKey = this.openAiKey;
    if (openAiKey) {
      try {
        return {
          reply: await askOpenAi(openAiKey, conversation),
          configured: true,
        };
      } catch (error) {
        this.logger.error('Erro ao chamar a API da OpenAI', error as Error);
        return {
          reply: 'Não consegui responder agora, tenta de novo em instantes.',
          configured: true,
        };
      }
    }

    try {
      return {
        reply: await askAnthropic(this.client!, conversation),
        configured: true,
      };
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) {
        this.logger.error('Chave da API Anthropic inválida ou expirada');
        return {
          reply:
            'O assistente virtual está com um problema de configuração. Fale direto com o estabelecimento.',
          configured: false,
        };
      }

      if (error instanceof Anthropic.RateLimitError) {
        return {
          reply:
            'Muita gente perguntando agora! Tenta de novo em alguns segundos.',
          configured: true,
        };
      }

      this.logger.error('Erro ao chamar a API da Anthropic', error as Error);
      return {
        reply: 'Não consegui responder agora, tenta de novo em instantes.',
        configured: true,
      };
    }
  }
}
