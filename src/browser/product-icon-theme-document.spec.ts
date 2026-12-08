/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import * as assert from 'node:assert/strict';
import {
    bytesToBase64DataUrl,
    fontFormatToMimeType,
    generateProductIconThemeCSS,
    IconRegistryContributionLike,
    IconRegistryLike,
    parseProductIconThemeDocument,
    resolveIconDefinitionFromDocument,
} from './product-icon-theme-document.js';

function createMockIconRegistry(entries: IconRegistryContributionLike[]): IconRegistryLike {
    const map = new Map(entries.map(e => [e.id, e]));
    return {
        getIcons: () => entries,
        getIcon: (id: string) => map.get(id),
    };
}

describe('product-icon-theme-document', () => {
    it('parses valid JSONC product icon theme documents and resolves primary & explicit fonts', () => {
        const jsonc = `{
            // Product icon theme comment
            "fonts": [
                {
                    "id": "primary-font",
                    "src": [
                        { "path": "./primary.woff2", "format": "woff2" },
                        { "path": "./primary.ttf", "format": "truetype" }
                    ],
                    "weight": "normal",
                    "style": "normal"
                },
                {
                    "id": "secondary-font",
                    "src": [
                        { "path": "./secondary.woff", "format": "woff" }
                    ]
                }
            ],
            "iconDefinitions": {
                "files": { "fontCharacter": "\\\\2710" },
                "search": { "fontCharacter": "\\\\2711", "fontId": "secondary-font" }
            }
        }`;

        const { document, warnings } = parseProductIconThemeDocument(
            jsonc,
            'pub_ext-fluent',
            relPath => `http://localhost:3000/hostedPlugin/pub_ext/theme/${relPath.replace(/^\.\//, '')}`
        );

        assert.equal(warnings.length, 0);
        assert.equal(document.fonts.size, 2);
        assert.equal(document.iconDefinitions.size, 2);

        const filesDef = document.iconDefinitions.get('files');
        assert.ok(filesDef);
        assert.equal(filesDef.fontCharacter, '\\2710');
        assert.equal(filesDef.font.id, 'primary-font');
        assert.equal(filesDef.font.cssFontFamily, 'pi-pub_ext-fluent-primary-font');
        assert.equal(filesDef.font.src.length, 2);

        const searchDef = document.iconDefinitions.get('search');
        assert.ok(searchDef);
        assert.equal(searchDef.font.id, 'secondary-font');
    });

    it('rejects invalid JSON or missing required properties', () => {
        assert.throws(() => parseProductIconThemeDocument('{ invalid', 'ns', () => 'http://x/f.woff'));
        assert.throws(() => parseProductIconThemeDocument('{"fonts": []}', 'ns', () => 'http://x/f.woff'));
        assert.throws(() => parseProductIconThemeDocument('{"iconDefinitions": {}}', 'ns', () => 'http://x/f.woff'));
    });

    it('collects warnings for invalid font metadata and skips unknown font references', () => {
        const json = JSON.stringify({
            fonts: [
                {
                    id: 'main',
                    weight: 'invalid-weight',
                    style: 'invalid-style',
                    src: [
                        { path: './ok.woff', format: 'woff' },
                        { path: './bad.xyz', format: 'unknown' },
                    ],
                },
            ],
            iconDefinitions: {
                files: { fontCharacter: '\\e001' },
                broken: { fontCharacter: '\\e002', fontId: 'nonexistent' },
                empty: {},
            },
        });

        const { document, warnings } = parseProductIconThemeDocument(json, 'test', p => `http://host/${p}`);
        assert.equal(document.iconDefinitions.size, 1);
        assert.ok(document.iconDefinitions.has('files'));
        assert.ok(warnings.length >= 4);
    });

    it('resolves inherited icon definitions through the icon registry without infinite loops', () => {
        const json = JSON.stringify({
            fonts: [{ id: 'myfont', src: [{ path: './f.woff', format: 'woff' }] }],
            iconDefinitions: {
                files: { fontCharacter: '\\e100' },
                'explorer-view-icon': { fontCharacter: '\\e200' },
            },
        });
        const { document } = parseProductIconThemeDocument(json, 'ns', p => `http://host/${p}`);
        const registry = createMockIconRegistry([
            { id: 'files', defaults: { fontCharacter: '\\eaf0' } },
            { id: 'explorer-view-icon', defaults: { id: 'files' } },
            { id: 'custom-files-alias', defaults: { id: 'files' } },
            { id: 'cycle-a', defaults: { id: 'cycle-b' } },
            { id: 'cycle-b', defaults: { id: 'cycle-a' } },
        ]);

        const explorerDef = resolveIconDefinitionFromDocument(registry.getIcon('explorer-view-icon')!, document, registry);
        assert.equal(explorerDef?.fontCharacter, '\\e200');

        const aliasDef = resolveIconDefinitionFromDocument(registry.getIcon('custom-files-alias')!, document, registry);
        assert.equal(aliasDef?.fontCharacter, '\\e100');

        const cycleDef = resolveIconDefinitionFromDocument(registry.getIcon('cycle-a')!, document, registry);
        assert.equal(cycleDef, undefined);
    });

    it('generates CSS with @font-face, :root vars, codicon rules, hardcoded Theia selectors, and semantic view selectors', () => {
        const json = JSON.stringify({
            fonts: [
                {
                    id: 'custom-icons',
                    weight: 'normal',
                    style: 'normal',
                    src: [{ path: './custom.woff2', format: 'woff2' }],
                },
            ],
            iconDefinitions: {
                files: { fontCharacter: '\\e001' },
                close: { fontCharacter: '\\e002' },
                'chevron-right': { fontCharacter: '\\e003' },
                'explorer-view-icon': { fontCharacter: '\\e004' },
            },
        });
        const { document } = parseProductIconThemeDocument(json, 'my-theme', () => 'http://localhost:3000/hostedPlugin/ext/custom.woff2');
        const registry = createMockIconRegistry([
            { id: 'files', defaults: { fontCharacter: '\\eaf0' } },
            { id: 'search-view-icon', defaults: { id: 'search' } },
            { id: 'panel-close', defaults: { id: 'close' } },
        ]);

        const css = generateProductIconThemeCSS(document, registry);
        assert.ok(css.includes("@font-face { src: url('http://localhost:3000/hostedPlugin/ext/custom.woff2') format('woff2');"));
        assert.ok(css.includes('font-family: "pi-my-theme-custom-icons";'));
        assert.ok(css.includes('font-display: block;'));
        assert.ok(css.includes('--vscode-icon-files-content: "\\e001";'));
        assert.ok(css.includes('.codicon.codicon-files::before, .codicon-files::before { content: "\\e001"; font-family: "pi-my-theme-custom-icons"; }'));
        assert.ok(css.includes('.codicon.codicon-panel-close::before, .codicon-panel-close::before { content: "\\e002";'));
        assert.ok(css.includes('.codicon.codicon-dialog-close::before, .codicon-dialog-close::before { content: "\\e002";'));
        assert.ok(css.includes('.lm-TabBar-tabCloseIcon::before'));
        assert.ok(css.includes('.theia-breadcrumbs .theia-breadcrumb-item:not(:last-of-type)::after'));
        assert.ok(css.includes('#shell-tab-explorer-view-container .lm-TabBar-tabIcon::before { content: "\\e004";'));
        assert.ok(!css.includes('#shell-tab-search-view-container'));
    });

    it('safely escapes malicious characters in fontCharacter to prevent CSS injection', () => {
        const json = JSON.stringify({
            fonts: [{ id: 'safe', src: [{ path: './f.woff', format: 'woff' }] }],
            iconDefinitions: {
                files: { fontCharacter: '"; } body { background: red; } .x { content: "' },
            },
        });
        const { document } = parseProductIconThemeDocument(json, 'sec', () => 'http://localhost:3000/f.woff');
        const css = generateProductIconThemeCSS(document);
        assert.ok(css.includes('content: "\\"; } body { background: red; } .x { content: \\"";'));
        assert.ok(!css.includes('content: ""; }'));
    });

    it('encodes font binaries into base64 data URLs with accurate MIME types', () => {
        assert.equal(fontFormatToMimeType('woff'), 'font/woff');
        assert.equal(fontFormatToMimeType('woff2'), 'font/woff2');
        assert.equal(fontFormatToMimeType('truetype'), 'font/ttf');
        assert.equal(fontFormatToMimeType('opentype'), 'font/otf');
        assert.equal(fontFormatToMimeType('svg'), 'image/svg+xml');

        const sample = new Uint8Array([0x77, 0x4f, 0x46, 0x46]);
        assert.equal(bytesToBase64DataUrl(sample, 'woff'), 'data:font/woff;base64,d09GRg==');
    });
});
