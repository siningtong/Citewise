import axios from "axios";
import { create } from "zustand";
import { askStream } from "../api";
import type { StreamEvent } from "../api";

// pending: nothing received yet. streaming: text is arriving.
export type MessageStatus = "pending" | "streaming" | "done" | "error";

export type Message = {
  id: string;
  question: string;
  answer?: string;
  error?: string;
  status: MessageStatus;
};

type ChatState = {
  messages: Message[];
  isAsking: boolean;
  askQuestion: (question: string) => Promise<void>;
  clearMessages: () => void;
};

function toErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    return err.response
      ? `Request failed with status ${err.response.status}`
      : "Could not reach the server";
  }
  return "Something went wrong";
}

export const useChatStore = create<ChatState>()((set) => ({
  messages: [],
  isAsking: false,

  askQuestion: async (question) => {
    const id = crypto.randomUUID();

    // Change this one message and leave the others as they are.
    const update = (change: (message: Message) => Partial<Message>) =>
      set((state) => ({
        messages: state.messages.map((message) =>
          message.id === id ? { ...message, ...change(message) } : message,
        ),
      }));

    // Show the question right away; the answer fills in as it streams.
    set((state) => ({
      isAsking: true,
      messages: [...state.messages, { id, question, status: "pending" }],
    }));

    function handleEvent(event: StreamEvent) {
      if (event.type === "delta") {
        update((message) => ({
          answer: (message.answer ?? "") + event.text,
          status: "streaming",
        }));
      } else if (event.type === "done") {
        update(() => ({ status: "done" }));
      } else {
        update(() => ({ status: "error", error: event.message }));
      }
    }

    try {
      await askStream(question, handleEvent);
      // The stream closed without "done" or "error", so the answer is incomplete.
      update((message) =>
        message.status === "pending" || message.status === "streaming"
          ? { status: "error", error: "The answer was cut off. Please try again." }
          : {},
      );
    } catch (err) {
      update(() => ({ status: "error", error: toErrorMessage(err) }));
    } finally {
      set({ isAsking: false });
    }
  },

  clearMessages: () => set({ messages: [] }),
}));
