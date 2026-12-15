// opencode-roundtable — OpenCode 2.x plugin entry point
//
// Exports `setup(ctx)` registering the roundtable/chorus tools and their
// subagents through the V2 plugin context transforms.

import type { Plugin } from "@opencode/plugin";
import { loadConfig } from "./types.js";
import { handleRoundtable } from "./roundtable.js";
import { loadChorusConfig } from "./chorus/types.js";
import { handleChorus } from "./chorus/chorus.js";
import { createV2SessionClient } from "./v2-adapter.js";
import { buildAgentDefinitions } from "./agents.js";
import { researchPermissions } from "./permissions.js";
import {
  roundtableDescription,
  chorusDescription,
  roundtableInputSchema,
  chorusInputSchema,
} from "./tool-definitions.js";

type PluginContext = Plugin.Context;

interface ToolArgs {
  query: string;
  maxRounds?: number | null;
  hideLimit?: boolean;
  debug?: boolean;
}

export async function setup(ctx: PluginContext): Promise<void> {
  const config = loadConfig(ctx.options);
  const chorusConfig = loadChorusConfig(ctx.options);
  const client = createV2SessionClient(ctx);

  const debaterPermissions = researchPermissions(config.enableDebaterTools);
  const criticPermissions = researchPermissions(config.enableCriticTools);
  const chorusPermissions = researchPermissions(chorusConfig.enableChorusTools);

  await ctx.tool.transform((editor) => {
    editor.add({
      name: "roundtable",
      description: roundtableDescription(),
      input: roundtableInputSchema(config),
      execute: async (input, context) => {
        const args = input as ToolArgs;
        const result = await handleRoundtable(client, config, {
          query: args.query,
          maxRounds: args.maxRounds,
          hideLimit: args.hideLimit,
          debug: args.debug,
        }, context.signal);
        return { content: result };
      },
    });
    editor.add({
      name: "chorus",
      description: chorusDescription(),
      input: chorusInputSchema(chorusConfig),
      execute: async (input, context) => {
        const args = input as ToolArgs;
        const result = await handleChorus(client, chorusConfig, {
          query: args.query,
          maxRounds: args.maxRounds,
          hideLimit: args.hideLimit,
          debug: args.debug,
        }, context.signal);
        return { content: result };
      },
    });
  });

  await ctx.agent.transform((editor) => {
    for (const def of buildAgentDefinitions()) {
      const existing = editor.get(def.name);
      const permissions = def.kind === "debater"
        ? debaterPermissions
        : def.kind === "critic"
          ? criticPermissions
          : chorusPermissions;
      editor.update(def.name, (agent) => {
        if (!existing) agent.mode = "subagent";
        agent.description = existing?.description ?? def.description;
        agent.system = existing?.system ?? def.system;
        agent.permissions = permissions.map((rule) => ({ ...rule }));
      });
    }
  });
}
