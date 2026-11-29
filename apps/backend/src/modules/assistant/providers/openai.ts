import {
  FALLBACK_REPLY,
  MAX_REPLY_TOKENS,
  MAX_TOOL_ROUNDS,
  type Conversation,
} from './conversation';

const DEFAULT_MODEL = 'gpt-4o-mini-2024-07-18';
// Temperatura baixa: o assistente deve ser previsível e seguir os dados, não improvisar.
const TEMPERATURE = 0.3;

export const openAiModel = () => process.env.OPENAI_MODEL || DEFAULT_MODEL;

export async function askOpenAi(
  apiKey: string,
  { system, history, message, definitions, runTool }: Conversation,
): Promise<string> {
  const messages: Record<string, unknown>[] = [
    { role: 'system', content: system },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: message },
  ];
  const tools = definitions.length
    ? definitions.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }))
    : undefined;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: openAiModel(),
        max_completion_tokens: MAX_REPLY_TOKENS,
        temperature: TEMPERATURE,
        messages,
        ...(tools ? { tools } : {}),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`OpenAI HTTP ${response.status}`);
    const data = (await response.json()) as {
      choices?: {
        message?: {
          content?: string | null;
          tool_calls?: {
            id: string;
            function: { name: string; arguments: string };
          }[];
        };
      }[];
    };
    const reply = data.choices?.[0]?.message;
    if (reply?.tool_calls?.length) {
      messages.push(reply);
      for (const call of reply.tool_calls) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: await runTool(call.function.name, call.function.arguments),
        });
      }
      continue;
    }
    return reply?.content?.trim() || FALLBACK_REPLY;
  }
  return FALLBACK_REPLY;
}
