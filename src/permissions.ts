// opencode-roundtable — OpenCode 2.x agent permission rules

export interface PermissionRule {
  action: string;
  resource: string;
  effect: "allow" | "deny" | "ask";
}

// OpenCode 2.x already prepends the base policy to every agent. The agent's
// rules are appended after it and the last matching rule wins, so a blanket deny
// narrows the surface to the research actions allowed below. The .env rules
// restore the base policy's asks after the read allow rule.
const RESEARCH_PERMISSIONS: PermissionRule[] = [
  { action: "*", resource: "*", effect: "deny" },
  { action: "read", resource: "*", effect: "allow" },
  { action: "read", resource: "*.env", effect: "ask" },
  { action: "read", resource: "*.env.*", effect: "ask" },
  { action: "read", resource: "*.env.example", effect: "allow" },
  { action: "glob", resource: "*", effect: "allow" },
  { action: "grep", resource: "*", effect: "allow" },
  { action: "webfetch", resource: "*", effect: "allow" },
  { action: "websearch", resource: "*", effect: "allow" },
  { action: "subagent", resource: "*", effect: "allow" },
  { action: "external_directory", resource: "*", effect: "allow" },
];

const NO_PERMISSIONS: PermissionRule[] = [
  { action: "*", resource: "*", effect: "deny" },
];

export function researchPermissions(enabled: boolean): PermissionRule[] {
  return (enabled ? RESEARCH_PERMISSIONS : NO_PERMISSIONS).map((rule) => ({
    ...rule,
  }));
}
