import type { ToolDefinition } from '../tools/definitions';

/** O que qualquer provedor de IA precisa para responder uma mensagem. */
export type Conversation = {
  system: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  message: string;
  definitions: ToolDefinition[];
  runTool: (name: string, args: unknown) => Promise<string>;
};

export const MAX_TOOL_ROUNDS = 4;
export const MAX_REPLY_TOKENS = 1024;
export const FALLBACK_REPLY =
  'Desculpa, não consegui gerar uma resposta agora.';
