// opencode-roundtable — Dual OpenCode 1.x / 2.x plugin entry point
//
// OpenCode 1.x calls `server(input, options)` and consumes the returned hooks.
// OpenCode 2.x calls `setup(ctx)` and registers tools/agents via transforms.
// One default export supports both, per the V1 plugin migration guide.

import type { PluginModule } from "@opencode-ai/plugin";
import type { Plugin } from "@opencode/plugin";
import { server } from "./v1.js";
import { setup } from "./v2.js";
import { PLUGIN_ID } from "./types.js";

type V2Plugin = Plugin.Plugin;

const pluginModule: PluginModule & V2Plugin = {
  id: PLUGIN_ID,
  server,
  setup,
};

export default pluginModule;
