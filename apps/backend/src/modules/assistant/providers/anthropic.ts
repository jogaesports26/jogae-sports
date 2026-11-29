import Anthropic from '@anthropic-ai/sdk';
import {
  FALLBACK_REPLY,
  MAX_REPLY_TOKENS,
  MAX_TOOL_ROUNDS,
  type Conversation,
} from './conversation';

// Trocar por 'claude-haiku-4-5' se o custo por mensagem for uma preocupação —
// é um chatbot de suporte simples, não precisa do modelo mais capaz pra isso.
export const ANTHROPIC_MODEL = 'claude-opus-5';

/** Lança os erros do SDK: quem chama decide o que dizer à pessoa. */
export async function askAnthropic(
  client: Anthropic,
  { system, history, message, definitions, runTool }: Conversation,
): Promise<string> {
  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user' as const, content: message },
  ];
  const tools: Anthropic.Tool[] | undefined = definitions.length
    ? definitions.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters as Anthropic.Tool['input_schema'],
      }))
    : undefined;
  const ask = () =>
    client.messages.create({
      model: ANTHROPIC_MODEL,
      max_tokens: MAX_REPLY_TOKENS,
      system,
      messages,
      ...(tools ? { tools } : {}),
    });

  let response = await ask();
  for (
    let round = 0;
    round < MAX_TOOL_ROUNDS && response.stop_reason === 'tool_use';
    round++
  ) {
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type === 'tool_use') {
        results.push({
          type: 'tool_result',
          tool_use_id: block.id,
          content: await runTool(block.name, block.input),
        });
      }
    }
    messages.push(
      { role: 'assistant', content: response.content },
      { role: 'user', content: results },
    );
    response = await ask();
  }

  const textBlock = response.content.find(
    (block): block is Anthropic.TextBlock => block.type === 'text',
  );
  return textBlock?.text ?? FALLBACK_REPLY;
}
