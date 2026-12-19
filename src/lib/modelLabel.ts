import { MODEL_LARGE } from "@/lib/aiService";

/**
 * Human-readable name of the model that actually answers students, built from
 * MODEL_LARGE so the UI cannot drift when Groq retires a model again.
 * The UI used to say "Llama 3 via Groq" long after Llama was retired.
 *   "openai/gpt-oss-120b" -> "GPT-OSS 120B via Groq"
 */
export function modelLabel(id: string): string {
  const name = id.split("/").pop() ?? id;
  return `${name.replace(/-(\d)/, " $1").toUpperCase()} via Groq`;
}

export const AI_MODEL_LABEL = modelLabel(MODEL_LARGE);
