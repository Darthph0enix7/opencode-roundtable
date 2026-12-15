// opencode-roundtable — OpenCode 1.x plugin entry point
//
// Exports `server(input, options)` returning the V1 hooks object.
// Agent registration: each role-specific system prompt is set as the agent's
// `prompt` field. OpenCode prepends it as the actual `system` message at
// inference time. Runtime spawning only sends round-specific user messages.

import type { PluginInput, PluginOptions, ToolDefinition } from "@opencode-ai/plugin";
import { loadConfig, DEBATERS, PLUGIN_ID } from "./types.js";
import { handleRoundtable } from "./roundtable.js";
import { loadChorusConfig, CHORUS_ROLES } from "./chorus/types.js";
import { handleChorus } from "./chorus/chorus.js";
import { createV1SessionClient } from "./v1-adapter.js";
import { buildAgentDefinitions } from "./agents.js";
import {
  ROUNDTABLE_QUERY_DESCRIPTION,
  ROUNDTABLE_HIDE_LIMIT_DESCRIPTION,
  ROUNDTABLE_DEBUG_DESCRIPTION,
  CHORUS_QUERY_DESCRIPTION,
  CHORUS_HIDE_LIMIT_DESCRIPTION,
  CHORUS_DEBUG_DESCRIPTION,
  roundtableDescription,
  chorusDescription,
  roundtableMaxRoundsDescription,
  chorusMaxRoundsDescription,
} from "./tool-definitions.js";
import { z } from "zod";

/// Tool permissions for debate-research agents.
///
/// PERMISSION TRADE-OFF: OpenCode's `bash`, `write`, and `edit` tools
/// trigger permission prompts on every invocation — this would break
/// the "fire-and-forget debate" UX. They're disabled by default.
///
/// The research surface is `read` + `glob` + `grep` + `webfetch` +
/// `websearch` + `task` (subagent delegation). These do NOT trigger
/// permission prompts.
///
/// If you want bash/write/edit for specific debates, set
/// `enableDebaterTools` and the corresponding agents will inherit
/// your session's permission policy. Per-call reasoning for research
/// (webfetch, websearch) is always enabled regardless.
const RESEARCH_TOOLS = {
  read: true,        // read files — no permission prompt
  glob: true,        // find files by pattern — no permission prompt
  grep: true,        // search code text — no permission prompt
  webfetch: true,    // fetch any URL — no permission prompt (HTTP GET)
  websearch: true,   // run web search (no-op if not installed)
  task: true,        // delegate to subagents — no permission prompt
  // Explicitly disabled — these trigger permission prompts
  write: false,
  edit: false,
  bash: false,
  todowrite: false,
  todoread: false,
};

export async function server(input: PluginInput, options?: PluginOptions) {
  const config = loadConfig(options);
  const client = createV1SessionClient(input.client, input.directory);

  const debaterTools = config.enableDebaterTools ? RESEARCH_TOOLS : { task: false };
  const criticTools  = config.enableCriticTools  ? RESEARCH_TOOLS : { task: false };
  const chorusConfig = loadChorusConfig(options ?? {});
  const chorusTools = chorusConfig.enableChorusTools ? RESEARCH_TOOLS : { task: false };

  // NOTE: the round-limit rule ({{maxRoundsRule}}) is deliberately NOT
  // embedded here — the agent prompt is static per plugin load, but the
  // rule depends on per-call hideLimit/maxRounds overrides. It is injected
  // dynamically into CRITIC_SCORING_PROMPT on every scoreRound call.

  const roundtableTool: ToolDefinition = {
    description: roundtableDescription(),
    args: {
      query: z.string().describe(ROUNDTABLE_QUERY_DESCRIPTION),
      maxRounds: z.number().nullable().optional().describe(roundtableMaxRoundsDescription(config)),
      hideLimit: z.boolean().optional().describe(ROUNDTABLE_HIDE_LIMIT_DESCRIPTION),
      debug: z.boolean().optional().describe(ROUNDTABLE_DEBUG_DESCRIPTION),
    },
    async execute(args, context) {
      const toolArgs = args as {
        query: string;
        maxRounds?: number | null;
        hideLimit?: boolean;
        debug?: boolean;
      };
      // The parent session id (the session that invoked the tool) links the
      // debate sessions to their parent — native abort propagation cancels
      // them when the user aborts the parent session.
      return handleRoundtable(client, config, {
        query: toolArgs.query,
        maxRounds: toolArgs.maxRounds,
        hideLimit: toolArgs.hideLimit,
        debug: toolArgs.debug,
      }, context.abort);
    },
  };

  const chorusTool: ToolDefinition = {
    description: chorusDescription(),
    args: {
      query: z.string().describe(CHORUS_QUERY_DESCRIPTION),
      maxRounds: z.number().nullable().optional().describe(chorusMaxRoundsDescription(chorusConfig)),
      hideLimit: z.boolean().optional().describe(CHORUS_HIDE_LIMIT_DESCRIPTION),
      debug: z.boolean().optional().describe(CHORUS_DEBUG_DESCRIPTION),
    },
    async execute(args, context) {
      const toolArgs = args as {
        query: string;
        maxRounds?: number | null;
        hideLimit?: boolean;
        debug?: boolean;
      };
      return handleChorus(client, chorusConfig, {
        query: toolArgs.query,
        maxRounds: toolArgs.maxRounds,
        hideLimit: toolArgs.hideLimit,
        debug: toolArgs.debug,
      }, context.abort);
    },
  };

  // Subagents only — the orchestrator (via OMO) calls the `roundtable` tool directly.
  // No primary agent needed.
  const allAgents: Record<string, unknown> = {};
  for (const def of buildAgentDefinitions()) {
    const tools = def.kind === "debater"
      ? debaterTools
      : def.kind === "critic"
        ? criticTools
        : chorusTools;
    allAgents[def.name] = {
      mode: "subagent",
      description: def.description,
      prompt: def.system,
      tools,
    };
  }

  return {
    // Expose `agent` at the Hooks top level — OpenChamber's Save Changes
    // handler iterates over this map to know which agents are editable.
    // (Matches the oh-my-opencode-slim pattern: returns `{ name, agent, ... }`.)
    name: PLUGIN_ID,
    agent: allAgents,

    tool: {
      roundtable: roundtableTool,
      chorus: chorusTool,
    },

    async config(cfg: Record<string, unknown>) {
      const agentConfig = (cfg.agent ?? {}) as Record<string, unknown>;
      // Merge our registered agents — existing user-defined models take priority.
      for (const [name, fullConfig] of Object.entries(allAgents)) {
        const existing = agentConfig[name];
        agentConfig[name] = {
          ...(fullConfig as Record<string, unknown>),
          ...(existing as Record<string, unknown> ?? {}),
        };
      }
      cfg.agent = agentConfig;
    },
  };
}
