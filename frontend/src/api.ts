import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
});

export type AskResponse = {
  answer: string;
};

export async function ask(question: string): Promise<AskResponse> {
  const response = await api.post<AskResponse>("/ask", { question });
  return response.data;
}

// One line of the NDJSON stream from POST /ask/stream.
export type StreamEvent =
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

// Uses axios's fetch adapter: the default adapter (XMLHttpRequest) hands over
// the body only when it has fully arrived, so the answer wouldn't stream.
export async function askStream(
  question: string,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await api.post<ReadableStream<Uint8Array<ArrayBuffer>>>(
    "/ask/stream",
    { question },
    { adapter: "fetch", responseType: "stream", signal },
  );

  const reader = response.data
    .pipeThrough(new TextDecoderStream())
    .getReader();

  // A chunk from the network can end in the middle of a line.
  // Keep the unfinished part here until the rest arrives.
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (line.trim() === "") continue;
      onEvent(JSON.parse(line) as StreamEvent);
    }
  }
}
