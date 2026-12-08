/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import * as jsoncparser from 'jsonc-parser';

export const FONT_ID_REGEX = /^([\w_-]+)$/;
export const FONT_WEIGHT_REGEX = /^(normal|bold|lighter|bolder|([1-9]\d{0,2}|1000))$/;
export const FONT_STYLE_REGEX = /^(normal|italic|oblique)$/;
export const FONT_FORMAT_REGEX = /^(woff|woff2|truetype|opentype|embedded-opentype|svg)$/;
const CSS_HEX_ESCAPE_REGEX = /^\\[0-9a-fA-F]{1,6}$/;

export interface ProductIconFontSource {
    readonly sourcePath: string;
    readonly url: string;
    readonly format: string;
}

const FONT_FORMAT_MIME_TYPES: Readonly<Record<string, string>> = {
    woff: 'font/woff',
    woff2: 'font/woff2',
    truetype: 'font/ttf',
    opentype: 'font/otf',
    'embedded-opentype': 'application/vnd.ms-fontobject',
    svg: 'image/svg+xml',
};

export function fontFormatToMimeType(format: string): string {
    return FONT_FORMAT_MIME_TYPES[format] ?? 'application/octet-stream';
}

export function bytesToBase64DataUrl(bytes: Uint8Array, format: string): string {
    const chunkSize = 0x8000;
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
        chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
    }
    const base64 = typeof btoa === 'function'
        ? btoa(chunks.join(''))
        : Buffer.from(bytes).toString('base64');
    return `data:${fontFormatToMimeType(format)};base64,${base64}`;
}

export interface ProductIconFontDefinition {
    readonly id: string;
    readonly cssFontFamily: string;
    readonly weight?: string;
    readonly style?: string;
    readonly src: ProductIconFontSource[];
}

export interface ProductIconDefinition {
    readonly fontCharacter: string;
    readonly font: ProductIconFontDefinition;
}

export interface ProductIconThemeDocument {
    readonly fonts: Map<string, ProductIconFontDefinition>;
    readonly iconDefinitions: Map<string, ProductIconDefinition>;
}

export interface ParsedProductIconThemeResult {
    readonly document: ProductIconThemeDocument;
    readonly warnings: string[];
}

export interface IconRegistryContributionLike {
    readonly id: string;
    readonly defaults: { readonly id: string } | { readonly fontCharacter: string; readonly font?: unknown };
}

export interface IconRegistryLike {
    getIcons(): IconRegistryContributionLike[];
    getIcon(id: string): IconRegistryContributionLike | undefined;
}

/**
 * Derived codicon mappings matching VS Code's `codiconsDerived`, allowing
 * semantic icon IDs to inherit from their base codicon when not explicitly defined.
 */
const DERIVED_ICON_FALLBACKS: Readonly<Record<string, string>> = {
    'dialog-error': 'error',
    'dialog-warning': 'warning',
    'dialog-info': 'info',
    'dialog-close': 'close',
    'tree-item-expanded': 'chevron-down',
    'tree-filter-on-type-on': 'list-filter',
    'tree-filter-on-type-off': 'list-selection',
    'tree-filter-clear': 'close',
    'tree-item-loading': 'loading',
    'menu-selection': 'check',
    'menu-submenu': 'chevron-right',
    'menubar-more': 'more',
    'scrollbar-button-left': 'triangle-left',
    'scrollbar-button-right': 'triangle-right',
    'scrollbar-button-up': 'triangle-up',
    'scrollbar-button-down': 'triangle-down',
    'toolbar-more': 'more',
    'quick-input-back': 'arrow-left',
    'widget-close': 'close',
};

/**
 * Maps VS Code semantic view icon IDs to Theia shell tab DOM selectors.
 * Applied when a product icon theme explicitly defines the semantic view icon ID.
 */
const THEIA_SEMANTIC_VIEW_TAB_SELECTORS: Readonly<Record<string, string[]>> = {
    'explorer-view-icon': ['#shell-tab-explorer-view-container .lm-TabBar-tabIcon::before'],
    'search-view-icon': [
        '#shell-tab-search-view-container .lm-TabBar-tabIcon::before',
        '#shell-tab-search-in-workspace .lm-TabBar-tabIcon::before',
    ],
    'source-control-view-icon': ['#shell-tab-scm-view-container .lm-TabBar-tabIcon::before'],
    'run-view-icon': ['#shell-tab-debug .lm-TabBar-tabIcon::before'],
    'extensions-view-icon': ['#shell-tab-vsx-extensions-view-container .lm-TabBar-tabIcon::before'],
    'outline-view-icon': ['#shell-tab-outline-view .lm-TabBar-tabIcon::before'],
    'test-view-icon': ['#shell-tab-test-view-container .lm-TabBar-tabIcon::before'],
    'timeline-view-icon': ['#shell-tab-timeline-view .lm-TabBar-tabIcon::before'],
    'markers-view-icon': ['#shell-tab-problems .lm-TabBar-tabIcon::before'],
    'output-view-icon': ['#shell-tab-outputView .lm-TabBar-tabIcon::before'],
};

interface RawFontSource {
    path?: unknown;
    format?: unknown;
}

interface RawFontDefinition {
    id?: unknown;
    weight?: unknown;
    style?: unknown;
    src?: unknown;
}

interface RawIconDefinition {
    fontCharacter?: unknown;
    fontId?: unknown;
}

interface RawProductIconThemeDocument {
    fonts?: unknown;
    iconDefinitions?: unknown;
}

export function sanitizeNamespace(value: string): string {
    return value.replace(/[^a-zA-Z0-9_-]/g, '-');
}

export function escapeCSSClassName(id: string): string {
    return id.replace(/[^a-zA-Z0-9_-]/g, ch => `\\${ch}`);
}

export function formatCSSStringValue(value: string): string {
    if (CSS_HEX_ESCAPE_REGEX.test(value)) {
        return `"${value}"`;
    }
    const escaped = value
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\n/g, '\\a ')
        .replace(/\r/g, '\\d ')
        .replace(/\f/g, '\\c ');
    return `"${escaped}"`;
}

export function escapeCSSUrl(url: string): string {
    const safe = url.replace(/['\\\n\r\f]/g, ch => encodeURIComponent(ch));
    return `url('${safe}')`;
}

export function parseProductIconThemeDocument(
    content: string,
    themeNamespace: string,
    resolveFontUrl: (relativePath: string) => string | undefined
): ParsedProductIconThemeResult {
    const parseErrors: jsoncparser.ParseError[] = [];
    const parsed = jsoncparser.parse(content, parseErrors, { disallowComments: false }) as RawProductIconThemeDocument | undefined;
    if (parseErrors.length > 0) {
        const errorDetails = parseErrors.map(e => jsoncparser.printParseErrorCode(e.error)).join(', ');
        throw new Error(`Problems parsing product icon theme JSON: ${errorDetails}`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid format for product icon theme file: Object expected.');
    }
    if (!parsed.iconDefinitions || typeof parsed.iconDefinitions !== 'object' || Array.isArray(parsed.iconDefinitions)
        || !Array.isArray(parsed.fonts) || parsed.fonts.length === 0) {
        throw new Error('Invalid format for product icon theme file: Must contain iconDefinitions and non-empty fonts array.');
    }

    const warnings: string[] = [];
    const sanitizedFonts = new Map<string, ProductIconFontDefinition>();
    const safeNamespace = sanitizeNamespace(themeNamespace);

    for (const rawFontEntry of parsed.fonts) {
        if (!rawFontEntry || typeof rawFontEntry !== 'object') {
            warnings.push('Invalid font entry in product icon theme. Skipping.');
            continue;
        }
        const font = rawFontEntry as RawFontDefinition;
        if (typeof font.id !== 'string' || !FONT_ID_REGEX.test(font.id)) {
            warnings.push(`Missing or invalid font id '${String(font.id)}'. Skipping font definition.`);
            continue;
        }

        let weight: string | undefined;
        if (font.weight !== undefined) {
            if (typeof font.weight === 'string' && FONT_WEIGHT_REGEX.test(font.weight)) {
                weight = font.weight;
            } else {
                warnings.push(`Invalid font weight '${String(font.weight)}' in font '${font.id}'. Ignoring setting.`);
            }
        }

        let style: string | undefined;
        if (font.style !== undefined) {
            if (typeof font.style === 'string' && FONT_STYLE_REGEX.test(font.style)) {
                style = font.style;
            } else {
                warnings.push(`Invalid font style '${String(font.style)}' in font '${font.id}'. Ignoring setting.`);
            }
        }

        const sanitizedSrc: ProductIconFontSource[] = [];
        if (Array.isArray(font.src)) {
            for (const rawSrcEntry of font.src) {
                if (!rawSrcEntry || typeof rawSrcEntry !== 'object') {
                    warnings.push(`Invalid font source in font '${font.id}'. Ignoring source.`);
                    continue;
                }
                const s = rawSrcEntry as RawFontSource;
                if (typeof s.path === 'string' && s.path && typeof s.format === 'string' && FONT_FORMAT_REGEX.test(s.format)) {
                    const resolvedUrl = resolveFontUrl(s.path);
                    if (resolvedUrl) {
                        sanitizedSrc.push({ sourcePath: s.path, url: resolvedUrl, format: s.format });
                    } else {
                        warnings.push(`Could not resolve font source path '${s.path}' in font '${font.id}'. Ignoring source.`);
                    }
                } else {
                    warnings.push(`Invalid font source in font '${font.id}'. Ignoring source.`);
                }
            }
        }

        if (sanitizedSrc.length > 0) {
            const cssFontFamily = `pi-${safeNamespace}-${font.id}`;
            sanitizedFonts.set(font.id, {
                id: font.id,
                cssFontFamily,
                weight,
                style,
                src: sanitizedSrc,
            });
        } else {
            warnings.push(`No valid font source in font '${font.id}'. Ignoring font definition.`);
        }
    }

    const iconDefinitions = new Map<string, ProductIconDefinition>();
    const firstFont = parsed.fonts[0] as RawFontDefinition | undefined;
    const primaryFontId = typeof firstFont?.id === 'string' ? firstFont.id : undefined;
    const rawIconDefinitions = parsed.iconDefinitions as Record<string, unknown>;

    for (const iconId of Object.keys(rawIconDefinitions)) {
        const rawDef = rawIconDefinitions[iconId];
        if (!rawDef || typeof rawDef !== 'object') {
            warnings.push(`Skipping invalid icon definition '${iconId}'.`);
            continue;
        }
        const definition = rawDef as RawIconDefinition;
        if (typeof definition.fontCharacter !== 'string' || !definition.fontCharacter) {
            warnings.push(`Skipping icon definition '${iconId}': fontCharacter needs to be defined.`);
            continue;
        }
        const fontId = typeof definition.fontId === 'string' ? definition.fontId : primaryFontId;
        const fontDef = fontId ? sanitizedFonts.get(fontId) : undefined;
        if (!fontDef) {
            warnings.push(`Skipping icon definition '${iconId}'. Unknown font '${String(fontId)}'.`);
            continue;
        }
        iconDefinitions.set(iconId, {
            fontCharacter: definition.fontCharacter,
            font: fontDef,
        });
    }

    return {
        document: {
            fonts: sanitizedFonts,
            iconDefinitions,
        },
        warnings,
    };
}

function isThemeIconReference(value: unknown): value is { readonly id: string } {
    return typeof value === 'object' && Boolean(value) && 'id' in (value as object) && typeof (value as { id: unknown }).id === 'string';
}

export function resolveIconDefinitionFromDocument(
    contribution: IconRegistryContributionLike,
    document: ProductIconThemeDocument,
    iconRegistry?: IconRegistryLike
): ProductIconDefinition | undefined {
    const direct = document.iconDefinitions.get(contribution.id);
    if (direct) {
        return direct;
    }

    const visited = new Set<string>([contribution.id]);
    let currentDefaults: unknown = contribution.defaults;

    while (isThemeIconReference(currentDefaults)) {
        const targetId = currentDefaults.id;
        if (visited.has(targetId)) {
            break;
        }
        visited.add(targetId);

        const targetDef = document.iconDefinitions.get(targetId);
        if (targetDef) {
            return targetDef;
        }
        const nextContribution = iconRegistry?.getIcon(targetId);
        if (!nextContribution) {
            const derivedFallback = DERIVED_ICON_FALLBACKS[targetId];
            if (derivedFallback) {
                currentDefaults = { id: derivedFallback };
                continue;
            }
            break;
        }
        currentDefaults = nextContribution.defaults;
    }

    const derivedId = DERIVED_ICON_FALLBACKS[contribution.id];
    if (derivedId && !visited.has(derivedId)) {
        return document.iconDefinitions.get(derivedId);
    }

    return undefined;
}

export function generateProductIconThemeCSS(
    document: ProductIconThemeDocument,
    iconRegistry?: IconRegistryLike
): string {
    const resolvedIcons = new Map<string, ProductIconDefinition>();

    for (const [iconId, def] of document.iconDefinitions.entries()) {
        resolvedIcons.set(iconId, def);
    }

    if (iconRegistry) {
        for (const contribution of iconRegistry.getIcons()) {
            if (!resolvedIcons.has(contribution.id)) {
                const resolved = resolveIconDefinitionFromDocument(contribution, document, iconRegistry);
                if (resolved) {
                    resolvedIcons.set(contribution.id, resolved);
                }
            }
        }
    }

    for (const [derivedId, baseId] of Object.entries(DERIVED_ICON_FALLBACKS)) {
        if (!resolvedIcons.has(derivedId)) {
            const baseDef = resolvedIcons.get(baseId);
            if (baseDef) {
                resolvedIcons.set(derivedId, baseDef);
            }
        }
    }

    if (resolvedIcons.size === 0) {
        return '';
    }

    const usedFonts = new Map<string, ProductIconFontDefinition>();
    const rules: string[] = [];
    const rootVars: string[] = [];

    for (const [iconId, def] of resolvedIcons.entries()) {
        usedFonts.set(def.font.cssFontFamily, def.font);
        const cssId = escapeCSSClassName(iconId);
        const cssChar = formatCSSStringValue(def.fontCharacter);
        const fontFamily = `"${def.font.cssFontFamily}"`;

        rootVars.push(`--vscode-icon-${cssId}-font-family: ${fontFamily};`);
        rootVars.push(`--vscode-icon-${cssId}-content: ${cssChar};`);
        rules.push(`.codicon.codicon-${cssId}::before, .codicon-${cssId}::before { content: ${cssChar}; font-family: ${fontFamily}; }`);
    }

    const addHardcodedRule = (selectors: string[], def: ProductIconDefinition | undefined): void => {
        if (!def) {
            return;
        }
        usedFonts.set(def.font.cssFontFamily, def.font);
        const cssChar = formatCSSStringValue(def.fontCharacter);
        const fontFamily = `"${def.font.cssFontFamily}"`;
        rules.push(`${selectors.join(', ')} { content: ${cssChar}; font-family: ${fontFamily}; }`);
    };

    addHardcodedRule([
        '.lm-TabBar.theia-app-centers .lm-TabBar-tab.lm-mod-closable:not(.theia-mod-dirty):hover > .lm-TabBar-tabCloseIcon::before',
        '.lm-TabBar.theia-app-centers .lm-TabBar-tab.lm-mod-closable:not(.theia-mod-dirty).lm-mod-current > .lm-TabBar-tabCloseIcon::before',
        '.lm-TabBar.theia-app-centers .lm-TabBar-tab.lm-mod-closable.theia-mod-dirty > .lm-TabBar-tabCloseIcon:hover::before',
    ], resolvedIcons.get('widget-close') ?? resolvedIcons.get('close'));

    addHardcodedRule([
        '.lm-TabBar.theia-app-centers .lm-TabBar-tab.lm-mod-closable.theia-mod-dirty > .lm-TabBar-tabCloseIcon::before',
    ], resolvedIcons.get('circle-filled'));

    addHardcodedRule([
        '.lm-TabBar.theia-app-centers .lm-TabBar-tab.theia-mod-pinned > .lm-TabBar-tabCloseIcon::before',
    ], resolvedIcons.get('pinned'));

    addHardcodedRule([
        '.lm-TabBar.theia-app-centers .lm-TabBar-tab.theia-mod-pinned.theia-mod-dirty > .lm-TabBar-tabCloseIcon::before',
    ], resolvedIcons.get('pinned-dirty'));

    addHardcodedRule([
        '.lm-TabBar-tabLock::after',
    ], resolvedIcons.get('lock'));

    addHardcodedRule([
        '.lm-Menu-item.lm-mod-toggled > .lm-Menu-itemIcon::before',
    ], resolvedIcons.get('menu-selection') ?? resolvedIcons.get('check'));

    addHardcodedRule([
        '.lm-Menu-item[data-type="submenu"] > .lm-Menu-itemSubmenuIcon::before',
    ], resolvedIcons.get('menu-submenu') ?? resolvedIcons.get('chevron-right'));

    addHardcodedRule([
        '.theia-breadcrumbs .theia-breadcrumb-item:not(:last-of-type)::after',
    ], resolvedIcons.get('chevron-right'));

    for (const [semanticId, selectors] of Object.entries(THEIA_SEMANTIC_VIEW_TAB_SELECTORS)) {
        const explicitDef = document.iconDefinitions.get(semanticId);
        if (explicitDef) {
            addHardcodedRule(selectors, explicitDef);
        }
    }

    const fontFaceRules: string[] = [];
    for (const font of usedFonts.values()) {
        const srcList = font.src.map(s => `${escapeCSSUrl(s.url)} format('${s.format}')`).join(', ');
        const weightRule = font.weight ? ` font-weight: ${font.weight};` : '';
        const styleRule = font.style ? ` font-style: ${font.style};` : '';
        fontFaceRules.push(`@font-face { src: ${srcList}; font-family: "${font.cssFontFamily}";${weightRule}${styleRule} font-display: block; }`);
    }

    const rootRule = `:root { ${rootVars.join(' ')} }`;
    return [...fontFaceRules, rootRule, ...rules].join('\n');
}
