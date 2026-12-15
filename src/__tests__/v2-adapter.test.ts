import { describe, expect, test } from "bun:test";
import type { Plugin } from "@opencode/plugin";
import { createV2SessionClient } from "../v2-adapter.js";

type AnyRecord = Record<string, any>;
type PluginContext = Plugin.Context;

function ctxWith(overrides: AnyRecord = {}): {
  ctx: PluginContext;
  calls: Array<{ method: string; input: unknown }>;
} {
  const calls: Array<{ method: string; input: unknown }> = [];
  const record = (method: string, input: unknown) => {
    calls.push({ method, input });
  };
  const session: AnyRecord = {
    create: async (input: unknown) => {
      record("create", input);
      return { id: "s-1" };
    },
    remove: async (input: unknown) => {
      record("remove", input);
    },
    interrupt: async (input: unknown) => {
      record("interrupt", input);
      return { interrupted: true };
    },
    switchAgent: async (input: unknown) => {
      record("switchAgent", input);
    },
    prompt: async (input: unknown) => {
      record("prompt", input);
      return { id: "m-user" };
    },
    wait: async (input: unknown) => {
      record("wait", input);
    },
    context: async (input: unknown) => {
      record("context", input);
      return [
        { id: "m-old-user", type: "user" },
        { id: "m-old-assistant", type: "assistant", content: [{ type: "text", text: "old" }] },
        { id: "m-user", type: "user" },
        {
          id: "m-assistant",
          type: "assistant",
          content: [
            { type: "reasoning", text: "hidden" },
            { type: "text", text: "new " },
            { type: "tool", name: "read" },
            { type: "text", text: "answer" },
          ],
          tokens: { input: 11, output: 22, reasoning: 0, cache: { read: 0, write: 0 } },
        },
        { id: "m-idle", type: "idle", outcome: "succeeded" },
      ];
    },
    ...overrides,
  };
  return {
    ctx: { location: { directory: "/repo" }, session } as unknown as PluginContext,
    calls,
  };
}

describe("V2 session client adapter", () => {
  test("creates sessions at the plugin location", async () => {
    const { ctx, calls } = ctxWith();
    const adapter = createV2SessionClient(ctx);
    await expect(adapter.createSession()).resolves.toBe("s-1");
    expect(calls[0]).toEqual({
      method: "create",
      input: { location: { directory: "/repo" } },
    });
  });

  test("removes and interrupts by session id", async () => {
    const { ctx, calls } = ctxWith();
    const adapter = createV2SessionClient(ctx);
    await adapter.deleteSession("s-1");
    await adapter.abortSession("s-1");
    expect(calls).toEqual([
      { method: "remove", input: { sessionID: "s-1" } },
      { method: "interrupt", input: { sessionID: "s-1", resume: false } },
    ]);
  });

  test("switches agent once, queues prompt, waits, and extracts assistant text", async () => {
    const { ctx, calls } = ctxWith();
    const adapter = createV2SessionClient(ctx);

    const first = await adapter.promptAgent({
      sessionId: "s-1",
      agent: "roundtable-skeptic",
      prompt: "argue",
    });
    const second = await adapter.promptAgent({
      sessionId: "s-1",
      agent: "roundtable-skeptic",
      prompt: "revise",
    });

    expect(first.text).toBe("new answer");
    expect(first.tokens?.input).toBe(11);
    expect(first.tokens?.output).toBe(22);
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(calls.filter((c) => c.method === "switchAgent")).toEqual([
      {
        method: "switchAgent",
        input: { sessionID: "s-1", agent: "roundtable-skeptic" },
      },
    ]);
    expect(calls.filter((c) => c.method === "prompt")).toEqual([
      {
        method: "prompt",
        input: { sessionID: "s-1", text: "argue", delivery: "queue" },
      },
      {
        method: "prompt",
        input: { sessionID: "s-1", text: "revise", delivery: "queue" },
      },
    ]);
    expect(calls.filter((c) => c.method === "wait")).toHaveLength(2);
    expect(calls.filter((c) => c.method === "context")).toHaveLength(2);
  });

  test("uses the last user message when inbox id is absent from context", async () => {
    const { ctx } = ctxWith({
      prompt: async () => ({ id: "m-missing" }),
    });
    const adapter = createV2SessionClient(ctx);
    const result = await adapter.promptAgent({
      sessionId: "s-1",
      agent: "roundtable-skeptic",
      prompt: "argue",
    });
    expect(result.text).toBe("new answer");
  });

  test("maps assistant errors, idle errors, and missing responses", async () => {
    const errorCtx = ctxWith({
      context: async () => [
        { id: "m-user", type: "user" },
        {
          id: "m-assistant",
          type: "assistant",
          content: [],
          error: { type: "context_overflow", message: "too big" },
        },
      ],
    });
    const errorResult = await createV2SessionClient(errorCtx.ctx).promptAgent({
      sessionId: "s-1",
      agent: "a",
      prompt: "p",
    });
    expect(errorResult.error).toEqual({ name: "context_overflow", message: "too big" });

    const idleCtx = ctxWith({
      context: async () => [
        { id: "m-user", type: "user" },
        { id: "m-idle", type: "idle", outcome: "failed", error: { type: "provider_error", message: "boom" } },
      ],
    });
    const idleResult = await createV2SessionClient(idleCtx.ctx).promptAgent({
      sessionId: "s-1",
      agent: "a",
      prompt: "p",
    });
    expect(idleResult.error).toEqual({ name: "provider_error", message: "boom" });

    const emptyCtx = ctxWith({
      context: async () => [{ id: "m-user", type: "user" }],
    });
    const emptyResult = await createV2SessionClient(emptyCtx.ctx).promptAgent({
      sessionId: "s-1",
      agent: "a",
      prompt: "p",
    });
    expect(emptyResult.error?.name).toBe("no_response");
  });

  test("maps thrown errors", async () => {
    const { ctx } = ctxWith({
      prompt: async () => {
        throw new Error("connection lost");
      },
    });
    const result = await createV2SessionClient(ctx).promptAgent({
      sessionId: "s-1",
      agent: "a",
      prompt: "p",
    });
    expect(result.error).toEqual({ name: "Error", message: "connection lost" });
  });
});
