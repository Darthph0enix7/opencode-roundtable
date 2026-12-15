// opencode-roundtable — OpenCode 2.x SessionClient adapter

import type { Plugin } from "@opencode/plugin";
import {
  sessionError,
  type SessionClient,
  type SessionError,
  type SessionPromptResult,
} from "./session-client.js";

type PluginContext = Plugin.Context;
type SessionMessage = Awaited<ReturnType<PluginContext["session"]["context"]>>[number];
type AssistantMessage = Extract<SessionMessage, { type: "assistant" }>;
type IdleMessage = Extract<SessionMessage, { type: "idle" }>;

function unknownError(error: unknown): SessionError {
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const name =
      typeof record.name === "string"
        ? record.name
        : typeof record.type === "string"
          ? record.type
          : "error";
    const message =
      typeof record.message === "string" ? record.message : JSON.stringify(error);
    return sessionError(name, message);
  }
  return sessionError("error", String(error));
}

function findLastUserIndex(messages: readonly SessionMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].type === "user") return i;
  }
  return -1;
}

export function createV2SessionClient(ctx: PluginContext): SessionClient {
  const directory = ctx.location.directory;
  const switchedAgents = new Set<string>();

  return {
    async createSession() {
      const session = await ctx.session.create({ location: { directory } });
      return session.id;
    },

    async deleteSession(sessionId) {
      await ctx.session.remove({ sessionID: sessionId });
    },

    async abortSession(sessionId) {
      await ctx.session.interrupt({ sessionID: sessionId, resume: false });
    },

    async promptAgent({ sessionId, agent, prompt }): Promise<SessionPromptResult> {
      try {
        if (!switchedAgents.has(sessionId)) {
          await ctx.session.switchAgent({ sessionID: sessionId, agent });
          switchedAgents.add(sessionId);
        }

        const inbox = await ctx.session.prompt({
          sessionID: sessionId,
          text: prompt,
          delivery: "queue",
        });
        await ctx.session.wait({ sessionID: sessionId });
        const messages = await ctx.session.context({ sessionID: sessionId });

        const inboxIndex = messages.findIndex((message) => message.id === inbox.id);
        const startIndex = inboxIndex >= 0 ? inboxIndex : findLastUserIndex(messages);
        const tail = startIndex >= 0 ? messages.slice(startIndex + 1) : messages.slice(-4);

        const assistants = tail.filter(
          (message): message is AssistantMessage => message.type === "assistant",
        );
        const assistant = assistants[assistants.length - 1];
        if (!assistant) {
          const idles = tail.filter(
            (message): message is IdleMessage => message.type === "idle",
          );
          const idle = idles[idles.length - 1];
          if (idle?.error) {
            return {
              text: "",
              error: sessionError(
                idle.error.type ?? "message_error",
                idle.error.message ?? "session failed",
              ),
            };
          }
          return {
            text: "",
            error: sessionError("no_response", "session returned no assistant message"),
          };
        }

        if (assistant.error) {
          return {
            text: "",
            error: sessionError(
              assistant.error.type ?? "message_error",
              assistant.error.message ?? "message error",
            ),
          };
        }
        if (assistant.finish === "error") {
          return {
            text: "",
            error: sessionError("message_error", "assistant message failed"),
          };
        }

        const text = assistant.content
          .flatMap((part) => (part.type === "text" ? [part.text] : []))
          .join("");

        return { text, tokens: assistant.tokens, error: null };
      } catch (e) {
        return { text: "", error: unknownError(e) };
      }
    },
  };
}
