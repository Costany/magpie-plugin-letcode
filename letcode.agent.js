// Magpie agent plugin for letcode (~/.config/letcode/letcode.toml)

const ICON = "https://raw.githubusercontent.com/letr007/letcode/main/web/public/icon.svg";
const EFFORT_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
const VALID_EFFORT = /^[A-Za-z0-9._-]{1,64}$/;

export const agent = {
  id: "letcode",
  name: "Letcode",
  icon: ICON,
  bin: "letcode",
  dir: "~/.config/letcode",
  config: "~/.config/letcode/letcode.toml",
  format: "toml",
  model: "providers.magpie.models.active.model_override",
  ua: ["letcode"],
  library: {
    instructions: "~/.config/letcode/AGENTS.md",
    skills: "~/.config/letcode/skills",
  },
  notice:
    "letcode reads letcode.toml on startup; restart running sessions to pick up changes from Magpie.",
};

function effortRank(level) {
  const index = EFFORT_ORDER.indexOf(level);
  return index < 0 ? EFFORT_ORDER.length : index;
}

function pickProtocol(m) {
  const endpoints = Array.isArray(m.native_endpoints) ? m.native_endpoints : [];
  if (endpoints.includes("/v1/responses")) return "responses";
  if (endpoints.includes("/v1/messages")) return "anthropic";
  if (endpoints.includes("/v1/chat/completions")) return "completions";

  const id = m.id || "";
  const name = id.includes("/") ? id.slice(id.lastIndexOf("/") + 1) : id;
  if (/claude/i.test(name)) return "anthropic";
  if (/^(gpt-|o[134]($|-)|codex)/i.test(name)) return "responses";
  return "completions";
}

function buildModelEntry(m) {
  const entry = {
    protocol: pickProtocol(m),
  };
  const label = m.name || m.id;
  if (label) {
    entry.display = label;
  }
  if (Number.isInteger(m.context) && m.context > 0) {
    entry.context_window = m.context;
  }
  if (Number.isInteger(m.output) && m.output > 0) {
    entry.output_limit = m.output;
  }

  const capabilities = {};
  if (m.images) {
    capabilities.input_images = true;
  }

  if (Array.isArray(m.efforts)) {
    const seen = new Set();
    const efforts = [];
    for (const raw of m.efforts) {
      if (typeof raw !== "string") continue;
      const trimmed = raw.trim();
      if (!VALID_EFFORT.test(trimmed) || seen.has(trimmed)) continue;
      seen.add(trimmed);
      efforts.push(trimmed);
    }
    if (efforts.length > 0) {
      efforts.sort((a, b) => effortRank(a) - effortRank(b));
      capabilities.reasoning = true;
      entry.generation = { reasoning_efforts: efforts };
    }
  }

  if (Object.keys(capabilities).length > 0) {
    entry.capabilities = capabilities;
  }

  return entry;
}

export function connect({ gateway, model, models }) {
  const activeModel = model && typeof model === "object" ? model : {};
  const activeEntry = buildModelEntry(activeModel);

  const out = {
    config_version: 1,
    active_provider: "magpie",
    "providers.magpie.base_url": gateway.v1,
    "providers.magpie.api_key": gateway.key,
    "providers.magpie.model": "active",
    "providers.magpie.protocol": activeEntry.protocol,
  };

  for (const key of Object.keys(activeEntry)) {
    out["providers.magpie.models.active." + key] = activeEntry[key];
  }

  // Deduplicate by raw model id and keep every model (including the active one)
  // under a deterministic alias so subagent routes stay valid across model switches.
  const byId = new Map();
  if (Array.isArray(models)) {
    for (const m of models) {
      if (m && typeof m.id === "string" && m.id && !byId.has(m.id)) {
        byId.set(m.id, m);
      }
    }
  }
  if (typeof activeModel.id === "string" && activeModel.id && !byId.has(activeModel.id)) {
    byId.set(activeModel.id, activeModel);
  }

  const sorted = Array.from(byId.values()).sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  );

  const usedKeys = new Set(["active"]);
  const modelsTable = Object.create(null);
  for (const m of sorted) {
    const base =
      m.id
        .replace(/\//g, "__")
        .replace(/[^A-Za-z0-9._-]/g, "_")
        .slice(0, 128) || "model";
    const stem = base === "active" ? "magpie__active" : base;
    let key = stem;
    let suffix = 2;
    while (usedKeys.has(key)) {
      const tag = "_" + suffix++;
      key = stem.slice(0, 128 - tag.length) + tag;
    }
    usedKeys.add(key);

    modelsTable[key] = Object.assign(
      { model_override: m.id },
      buildModelEntry(m)
    );
  }

  if (sorted.length > 0) {
    out["providers.magpie.models"] = modelsTable;
  }

  return out;
}
