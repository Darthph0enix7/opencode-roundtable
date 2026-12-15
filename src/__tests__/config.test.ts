import { describe, expect, test } from "bun:test";
import {
  DEFAULT_CONFIG,
  PLUGIN_ID,
  loadConfig,
  evaluateStopping,
  createDebateState,
  SAFETY_CAP_ROUNDS,
} from "../types.js";
import {
  loadChorusConfig,
  DEFAULT_CHORUS_CONFIG,
  SAFETY_CAP_ROUNDS as CHORUS_SAFETY_CAP_ROUNDS,
} from "../chorus/types.js";

describe("loadConfig", () => {
  test("uses standard defaults", () => {
    const config = loadConfig();
    expect(config.mode).toBe("standard");
    expect(config.maxRounds).toBe(DEFAULT_CONFIG.maxRounds);
    expect(config.consensusThreshold).toBe(DEFAULT_CONFIG.consensusThreshold);
    expect(config.hideRoundLimit).toBe(false);
  });

  test("applies mode presets", () => {
    expect(loadConfig({ mode: "light" }).maxRounds).toBe(3);
    expect(loadConfig({ mode: "heavy" }).maxRounds).toBe(7);
    const free = loadConfig({ mode: "free" });
    expect(free.maxRounds).toBeNull();
    expect(free.hideRoundLimit).toBe(true);
  });

  test("explicit options override mode presets", () => {
    const config = loadConfig({ mode: "light", maxRounds: 9, hideRoundLimit: true });
    expect(config.mode).toBe("light");
    expect(config.maxRounds).toBe(9);
    expect(config.hideRoundLimit).toBe(true);
    expect(config.perAgentTimeout).toBe(60_000);
  });

  test("hideLimit aliases hideRoundLimit", () => {
    expect(loadConfig({ hideLimit: true }).hideRoundLimit).toBe(true);
    expect(loadConfig({ hideRoundLimit: true, hideLimit: false }).hideRoundLimit).toBe(false);
  });

  test("ignores explicit undefined values", () => {
    const config = loadConfig({ maxRounds: undefined, consensusThreshold: undefined });
    expect(config.maxRounds).toBe(DEFAULT_CONFIG.maxRounds);
    expect(config.consensusThreshold).toBe(DEFAULT_CONFIG.consensusThreshold);
  });

  test("plugin metadata stays stable", () => {
    expect(PLUGIN_ID).toBe("opencode-roundtable");
    expect(CHORUS_SAFETY_CAP_ROUNDS).toBe(12);
  });
});

describe("loadChorusConfig", () => {
  test("uses standard defaults", () => {
    const config = loadChorusConfig({});
    expect(config.mode).toBe(DEFAULT_CHORUS_CONFIG.mode);
    expect(config.maxRounds).toBe(DEFAULT_CHORUS_CONFIG.maxRounds);
    expect(config.minNewIdeas).toBe(2);
  });

  test("explicit options override mode presets", () => {
    const config = loadChorusConfig({ mode: "heavy", maxRounds: 2, minNewIdeas: 5 });
    expect(config.mode).toBe("heavy");
    expect(config.maxRounds).toBe(2);
    expect(config.minNewIdeas).toBe(5);
    expect(config.perAgentTimeout).toBe(180_000);
  });

  test("free mode is unbounded and hidden", () => {
    const config = loadChorusConfig({ mode: "free" });
    expect(config.maxRounds).toBeNull();
    expect(config.hideRoundLimit).toBe(true);
    expect(CHORUS_SAFETY_CAP_ROUNDS).toBe(12);
  });
});

describe("evaluateStopping", () => {
  test("stops on insufficient participants first", () => {
    const config = loadConfig({ maxRounds: 1 });
    const state = createDebateState("q", config);
    state.round = 1;
    state.activeDebaterCount = 1;
    state.consensusHistory = [0.99];
    expect(evaluateStopping(state)).toEqual({
      stop: true,
      reason: "insufficient_participants",
    });
  });

  test("stops on consensus threshold", () => {
    const config = loadConfig({ maxRounds: 5 });
    const state = createDebateState("q", config);
    state.round = 1;
    state.activeDebaterCount = 3;
    state.consensusHistory = [0.9];
    expect(evaluateStopping(state)).toEqual({
      stop: true,
      reason: "consensus_reached",
    });
  });
});
