// Brand icons are small favicons stored in /public/providers (served from our own origin, no third-party requests).
export interface Brand { name: string; logo: string }

const b = (name: string, file: string): Brand => ({ name, logo: `/providers/${file}.png` });

/** Provider kinds as the backend names them. */
export const PROVIDER_BRANDS: Record<string, Brand> = {
  openai: b('OpenAI', 'openai'),
  gemini: b('Google Gemini', 'gemini'),
  deepseek: b('DeepSeek', 'deepseek'),
  openrouter: b('OpenRouter', 'openrouter'),
  groq: b('Groq', 'groq'),
  mistral: b('Mistral', 'mistral'),
  together: b('Together AI', 'together'),
  xai: b('xAI', 'xai'),
  nvidia: b('NVIDIA NIM', 'nvidia'),
  cohere: b('Cohere', 'cohere'),
  zhipu: b('Z AI / Zhipu', 'zai'),
};

/** Model families, matched on the model id (first match wins). */
const MODEL_FAMILIES: Array<[RegExp, Brand]> = [
  [/gpt|\bo[134]\b|o[134]-|chatgpt/i, b('OpenAI', 'openai')],
  [/claude/i, b('Anthropic', 'anthropic')],
  [/gemini|gemma|palm/i, b('Google', 'google')],
  [/deepseek/i, b('DeepSeek', 'deepseek')],
  [/llama/i, b('Meta', 'meta')],
  [/minimax/i, b('MiniMax', 'minimax')],
  [/glm|zai|z-ai/i, b('Z.ai', 'zai')],
  [/qwen|qwq/i, b('Qwen', 'qwen')],
  [/kimi|moonshot/i, b('Moonshot', 'moonshot')],
  [/mistral|mixtral|pixtral|codestral|ministral/i, b('Mistral', 'mistral')],
  [/grok/i, b('xAI', 'xai')],
  [/command|cohere/i, b('Cohere', 'cohere')],
  [/nemotron|nvidia/i, b('NVIDIA', 'nvidia')],
  [/phi-|phi\d/i, b('Microsoft', 'microsoft')],
];

export function providerBrand(kind: string | undefined | null): Brand | null {
  return kind ? PROVIDER_BRANDS[kind] ?? null : null;
}

export function modelBrand(modelId: string | undefined | null): Brand | null {
  if (!modelId) return null;
  for (const [pattern, brand] of MODEL_FAMILIES) if (pattern.test(modelId)) return brand;
  return null;
}

/** "deepseek-ai/DeepSeek-V4-Flash-0731" -> "DeepSeek-V4-Flash-0731" */
export function shortModelName(modelId: string): string {
  const name = modelId.split('/').pop() ?? modelId;
  return name.replace(/^models\//, '');
}
