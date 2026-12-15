// opencode-roundtable — Shared agent definitions for OpenCode 1.x and 2.x

import { DEBATERS } from "./types.js";
import {
  SKEPTIC_SYSTEM,
  PRAGMATIST_SYSTEM,
  ARCHITECT_SYSTEM,
  CRITIC_SYSTEM,
} from "./prompts.js";
import { CHORUS_ROLES, CHORUS_CURATOR } from "./chorus/types.js";

export type AgentKind = "debater" | "critic" | "chorus" | "curator";

export interface AgentDefinition {
  name: string;
  description: string;
  system: string;
  kind: AgentKind;
}

export function buildAgentDefinitions(): AgentDefinition[] {
  const debaterPrompts: Record<string, string> = {
    "roundtable-skeptic": SKEPTIC_SYSTEM,
    "roundtable-pragmatist": PRAGMATIST_SYSTEM,
    "roundtable-architect": ARCHITECT_SYSTEM,
  };

  const agents: AgentDefinition[] = [];
  for (const def of DEBATERS) {
    agents.push({
      name: def.name,
      description: def.epistemicRole,
      system: debaterPrompts[def.name],
      kind: "debater",
    });
  }
  agents.push({
    name: "roundtable-critic",
    description:
      "Debate critic — scores consensus, decides continue/stop, synthesizes final report",
    system: CRITIC_SYSTEM,
    kind: "critic",
  });
  for (const role of CHORUS_ROLES) {
    agents.push({
      name: role.name,
      description: role.epistemicRole,
      system: role.systemPrompt,
      kind: "chorus",
    });
  }
  agents.push({
    name: CHORUS_CURATOR.name,
    description: CHORUS_CURATOR.epistemicRole,
    system: CHORUS_CURATOR.systemPrompt,
    kind: "curator",
  });
  return agents;
}
