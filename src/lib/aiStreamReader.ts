/** Shown when an answer breaks off midway. userFacingErrors passes it through. */
export const INCOMPLETE_ANSWER = "The AI stopped before finishing the answer. Please try again.";

/**
 * Reads an SSE answer, calling onToken for each piece of text, and returns the
 * whole text. Throws if the answer did not finish: callers save what this
 * returns, and half an answer must not be kept as a full one.
 */
export async function readAIStream(
  body: ReadableStream<Uint8Array>,
  onToken: (token: string) => void
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullResponse = "";
  let finished = false;

  const readLine = (raw: string) => {
    const line = raw.trim();
    if (!line.startsWith("data: ")) return;
    const json = line.substring(6);
    if (json === "[DONE]") { finished = true; return; }
    let parsed: any;
    try { parsed = JSON.parse(json); } catch { return; }
    if (parsed?.error) throw new Error(INCOMPLETE_ANSWER);
    const choice = parsed?.choices?.[0];
    const text = choice?.delta?.content || "";
    if (text) {
      onToken(text);
      fullResponse += text;
    }
    if (choice?.finish_reason) finished = true;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      // Keep the last, possibly incomplete line for the next read.
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(readLine);
    }
    readLine(buffer);
  } finally {
    reader.releaseLock();
  }

  if (!finished) throw new Error(INCOMPLETE_ANSWER);
  return fullResponse.trim() || "I couldn't generate a response. Please try rephrasing your question.";
}
