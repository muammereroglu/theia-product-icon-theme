# theia-product-icon-theme

A standalone, upgrade-resilient [Eclipse Theia](https://theia-ide.org/) extension that adds **VS Code Product Icon Theme** (`contributes.productIconThemes`) support to Eclipse Theia IDE and custom Theia-based applications.

Install any VS Code product icon theme extension (such as **Material Product Icons**, **Fluent Icons**, or **Carbon Product Icons**) from Open VSX or a local `.vsix` file, and replace the IDE's standard Codicons across the entire workbench without modifying upstream `@theia/*` packages.

## Features

- **VS Code `contributes.productIconThemes` manifest support**: Parses product icon theme extensions on the backend and registers/disposes them dynamically on install, disable, or uninstall.
- **Full JSONC theme parsing & icon inheritance**: Supports `fonts` (`woff`, `woff2`, `truetype`, `opentype`, `embedded-opentype`, `svg`), `iconDefinitions`, primary-font defaulting, Monaco `iconRegistry` inheritance chains, derived codicons, Theia's built-in tab/menu/breadcrumb codicon selectors, and semantic VS Code view icon IDs (`explorer-view-icon`, `search-view-icon`, `source-control-view-icon`, `run-view-icon`, `extensions-view-icon`, etc.).
- **Instant activation without page reload**: Inlines local plugin font binaries as `data:<mime>;base64,...` URLs via `FileService.readFile` (with automatic HTTP REST endpoint fallback), ensuring instant live switching, live Quick Pick previews, and full secondary window support.
- **VS Code-compatible UI & Settings**:
  - Preference `workbench.productIconTheme` (default `'Default'`) with dynamically updated Settings UI dropdown.
  - Command `Preferences: Product Icon Theme` (`workbench.action.selectProductIconTheme`) with live Quick Pick preview and Escape-to-revert.
  - Menus under **File → Preferences → Theme → Product Icon Theme** and **Manage → Themes → Product Icon Theme**.
  - **Set Product Icon Theme** action in the Extensions view context menu (works automatically when `@theia/vsx-registry` is present, with no hard dependency on it).
- **Upgrade-resilient by design**:
  - Declares `@theia/*` as `peerDependencies` (`>=1.78.0-next.0`) to prevent duplicate singleton modules across Theia upgrades.
  - Zero dependency on internal `@theia/plugin-utils` or `@theia/vsx-registry`.
  - Defensive, isolated Monaco `StandaloneThemeService` / `iconRegistry` bridge (`@theia/monaco-editor-core` is optional).
  - Automatically detects if a future Eclipse Theia release adds native `workbench.productIconTheme` support and defers to the built-in implementation without conflicts.

## Installation in Eclipse Theia IDE (or any Theia App)

Add `theia-product-icon-theme` to your application's `package.json` (`applications/browser/package.json` and/or `applications/electron/package.json`):

```json
{
  "dependencies": {
    "theia-product-icon-theme": "github:muammereroglu/theia-product-icon-theme#main"
  }
}
```

Or once published to npm:

```bash
yarn add theia-product-icon-theme
```

Then rebuild your Theia application:

```bash
yarn
yarn build
```

When upgrading Eclipse Theia or `theia-ide` in the future, keep the single `theia-product-icon-theme` entry in your application's `package.json` and rebuild.

## Requirements

- Eclipse Theia `>=1.78.0-next.0` (ESM-based Theia packages)
- Node.js `>=22`

## Development

```bash
npm install
npm run build
npm test
npm run lint
```

## License

[MIT](LICENSE)
