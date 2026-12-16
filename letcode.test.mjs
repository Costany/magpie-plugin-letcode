import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { agent, connect } from "./letcode.agent.js";

const gateway = {
  url: "http://127.0.0.1:3425",
  v1: "http://127.0.0.1:3425/v1",
  key: "magpie-letcode",
};

test("exports Magpie agent metadata matching package.json", () => {
  const pkg = JSON.parse(
    readFileSync(new URL("./package.json", import.meta.url), "utf8")
  );
  assert.equal(pkg.type, "module");
  assert.equal(pkg.main, undefined);
  assert.equal(pkg.magpie.agent, "./letcode.agent.js");
  assert.equal(pkg.magpie.icon, agent.icon);
  assert.equal(agent.id, "letcode");
  assert.equal(agent.name, "Letcode");
  assert.equal(agent.bin, "letcode");
  assert.equal(agent.config, "~/.config/letcode/letcode.toml");
  assert.equal(agent.format, "toml");
  assert.equal(agent.model, "providers.magpie.models.active.model_override");
  assert.deepEqual(agent.ua, ["letcode"]);
  assert.deepEqual(agent.library, {
    instructions: "~/.config/letcode/AGENTS.md",
    skills: "~/.config/letcode/skills",
  });
  assert.equal("settings" in agent, false);
});

test("maps active model and preserves stable aliases across model switches", () => {
  const models = [
    {
      id: "openai/gpt-5.4",
      name: "GPT-5.4",
      native_endpoints: ["/v1/responses"],
      context: 1000000,
      output: 128000,
      images: true,
      efforts: ["high", "low", "xhigh", "high"],
    },
    {
      id: "anthropic/claude-opus-4-6",
      name: "Claude Opus 4.6",
      native_endpoints: ["/v1/messages"],
      context: 200000,
      output: 64000,
      images: true,
      efforts: ["max", "low", "medium", "high"],
    },
    {
      id: "deepseek/deepseek-chat",
      name: "DeepSeek Chat",
      native_endpoints: ["/v1/chat/completions"],
      context: 128000,
      output: 8192,
      images: false,
      efforts: [],
    },
  ];

  const first = connect({ gateway, model: models[0], models });
  assert.equal(first.config_version, 1);
  assert.equal(first.active_provider, "magpie");
  assert.equal(first["providers.magpie.base_url"], gateway.v1);
  assert.equal(first["providers.magpie.api_key"], gateway.key);
  assert.equal(first["providers.magpie.model"], "active");
  assert.equal(first["providers.magpie.protocol"], "responses");
  assert.deepEqual(first["providers.magpie.models.active.capabilities"], {
    input_images: true,
    reasoning: true,
  });
  assert.deepEqual(first["providers.magpie.models.active.generation"], {
    reasoning_efforts: ["low", "high", "xhigh"],
  });

  // Switching the active model keeps every model's fixed alias intact.
  const second = connect({ gateway, model: models[1], models });
  assert.equal(second["providers.magpie.protocol"], "anthropic");
  assert.deepEqual(
    Object.keys(first["providers.magpie.models"]),
    Object.keys(second["providers.magpie.models"])
  );
  assert.deepEqual(Object.keys(second["providers.magpie.models"]), [
    "anthropic__claude-opus-4-6",
    "deepseek__deepseek-chat",
    "openai__gpt-5.4",
  ]);
  assert.equal(
    second["providers.magpie.models"]["openai__gpt-5.4"].model_override,
    "openai/gpt-5.4"
  );
  assert.equal(
    second["providers.magpie.models"]["anthropic__claude-opus-4-6"].model_override,
    "anthropic/claude-opus-4-6"
  );
});

test("omits reasoning capability and generation for non-reasoning models", () => {
  const nonReasoning = {
    id: "vendor/plain-model",
    name: "Plain Model",
    context: 64000,
    output: 4096,
    images: false,
    efforts: [],
  };
  const out = connect({ gateway, model: nonReasoning, models: [nonReasoning] });
  assert.equal("providers.magpie.models.active.capabilities" in out, false);
  assert.equal("providers.magpie.models.active.generation" in out, false);
  assert.equal(out["providers.magpie.protocol"], "completions");
  assert.equal(
    "capabilities" in out["providers.magpie.models"]["vendor__plain-model"],
    false
  );
  assert.equal(
    "generation" in out["providers.magpie.models"]["vendor__plain-model"],
    false
  );
});

test("deduplicates, validates, and sorts reasoning efforts without mutating input", () => {
  const inputEfforts = ["ultra", " high ", "", "bad effort!", "low", "high", "custom-1", "custom-1"];
  const snapshot = [...inputEfforts];
  const m = { id: "vendor/reasoner", efforts: inputEfforts };
  const out = connect({ gateway, model: m, models: [m] });

  assert.deepEqual(inputEfforts, snapshot);
  assert.deepEqual(out["providers.magpie.models.active.generation"], {
    reasoning_efforts: ["low", "high", "ultra", "custom-1"],
  });
});

test("infers protocol from model segment after last slash when native_endpoints is absent", () => {
  const models = [
    { id: "claude-relay/gpt-5.4" },
    { id: "openai-relay/claude-sonnet-4-6" },
    { id: "gpt-proxy/deepseek-v4" },
    { id: "o3-mini" },
  ];
  const out = connect({ gateway, model: models[0], models });
  const catalog = out["providers.magpie.models"];
  assert.equal(catalog["claude-relay__gpt-5.4"].protocol, "responses");
  assert.equal(catalog["openai-relay__claude-sonnet-4-6"].protocol, "anthropic");
  assert.equal(catalog["gpt-proxy__deepseek-v4"].protocol, "completions");
  assert.equal(catalog["o3-mini"].protocol, "responses");
});

test("handles duplicate ids, reserved active key, collisions, and long ids deterministically", () => {
  const longPrefix = "p/" + "a".repeat(130);
  const modelsA = [
    { id: "vendor/m@1" },
    { id: "vendor/m:1" },
    { id: "vendor/m:1", name: "Duplicate Ignored" },
    { id: "active" },
    { id: "magpie/active" },
    { id: longPrefix + "-x" },
    { id: longPrefix + "-y" },
  ];
  const modelsB = [...modelsA].reverse();

  const outA = connect({ gateway, model: modelsA[0], models: modelsA });
  const outB = connect({ gateway, model: modelsA[0], models: modelsB });

  const catalogA = outA["providers.magpie.models"];
  const catalogB = outB["providers.magpie.models"];

  assert.deepEqual(Object.keys(catalogA), Object.keys(catalogB));
  assert.equal("active" in catalogA, false);
  assert.equal(catalogA["magpie__active"].model_override, "active");
  assert.equal(catalogA["magpie__active_2"].model_override, "magpie/active");
  assert.equal(catalogA["vendor__m_1"].model_override, "vendor/m:1");
  assert.equal(catalogA["vendor__m_1_2"].model_override, "vendor/m@1");

  for (const key of Object.keys(catalogA)) {
    assert.ok(key.length >= 1 && key.length <= 128, `key length out of bounds: ${key}`);
    assert.match(key, /^[A-Za-z0-9._-]+$/, `invalid key identifier: ${key}`);
  }
});

test("works when models list is empty or omits the active model", () => {
  const out = connect({
    gateway,
    model: { id: "group/fast" },
    models: [],
  });
  assert.equal(out["providers.magpie.protocol"], "completions");
  assert.equal(out["providers.magpie.models"]["group__fast"].model_override, "group/fast");

  const empty = connect({ gateway });
  assert.equal("providers.magpie.models" in empty, false);
  assert.equal(empty["providers.magpie.model"], "active");
});
