# magpie-plugin-letcode

A zero-dependency [Magpie](https://github.com/yetone/magpie) agent plugin for [letcode](https://github.com/letr007/letcode).

零依赖的 [Magpie](https://github.com/yetone/magpie) Agent 插件，用于在 Magpie 中代理并管理 [letcode](https://github.com/letr007/letcode) 的模型与配置。

## What it does / 功能说明

- Registers **Letcode** on Magpie's Agents page with official icon, Usage attribution (`letcode`), and Library paths (`~/.config/letcode/AGENTS.md` and `~/.config/letcode/skills`).
- Writes a `[providers.magpie]` block into `~/.config/letcode/letcode.toml` and sets `active_provider = "magpie"`, leaving your other providers untouched.
- Maps Magpie's selected model to `[providers.magpie.models.active]` (`model_override`) and syncs all Magpie models under `[providers.magpie.models]` with valid deterministic `letcode` identifiers (`/` → `__`). The active model also retains its stable alias in the model catalog so subagent routes stay intact when you switch models in Magpie.
- Infers protocol (`responses`, `anthropic`, or `completions`) from Magpie's `native_endpoints` (with model-name fallback) and passes through each model's context window, output limit, image support, and deduplicated `reasoning_efforts`.
- Restores your previous `active_provider` and removes Magpie's managed `[providers.magpie]` entries when disconnected.

## Install / 安装

From GitHub (recommended / 推荐):

```sh
magpie plugin add github:Costany/magpie-plugin-letcode
```

From a local clone / 本地目录安装:

```sh
magpie plugin add ./magpie-plugin-letcode
```

## Usage / 使用

```sh
# Select a model for letcode in Magpie (or pick it on the Agents page)
magpie letcode <provider/model>

# Disconnect letcode from Magpie and restore previous config
magpie letcode disconnect
```

## Notes / 注意事项

- `letcode` reads `~/.config/letcode/letcode.toml` on startup. Restart running `letcode` sessions after switching models in Magpie; inside a running session, use `/model` to switch among already-synced models and `/reasoning` to adjust reasoning effort.
- If you reference `magpie/<model-alias>` in `[agents.*]` subagent routes, update or remove those references before disconnecting `letcode` from Magpie.

## Development / 开发与测试

```sh
npm test
# or
bun test
```

## License

[MIT](./LICENSE)
