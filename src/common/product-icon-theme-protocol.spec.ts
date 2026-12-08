/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import * as assert from 'node:assert/strict';
import { PluginPackage } from '@theia/plugin-ext/lib/common/plugin-protocol';
import {
    encodePluginAssetPath,
    getProductIconThemeContributions,
    readProductIconThemes,
} from './product-icon-theme-protocol.js';

function createPackage(contributes?: Record<string, unknown>): PluginPackage {
    return {
        name: 'test-product-icons',
        publisher: 'test-pub',
        version: '1.0.0',
        engines: { vscode: '^1.80.0' },
        packagePath: '/tmp/test-product-icons',
        contributes,
    } as unknown as PluginPackage;
}

describe('product-icon-theme-protocol', () => {
    it('returns undefined when contributes.productIconThemes is absent', () => {
        const warnings: string[] = [];
        const result = readProductIconThemes(createPackage({}), p => `file:///ext/${p}`, m => warnings.push(m));
        assert.equal(result, undefined);
        assert.equal(warnings.length, 0);
    });

    it('parses valid productIconThemes entries and resolves URIs', () => {
        const warnings: string[] = [];
        const pkg = createPackage({
            productIconThemes: [
                {
                    id: 'fluent-icons',
                    label: 'Fluent Icons',
                    description: 'Fluent UI icons',
                    path: './theme/fluent-icons.json',
                },
                {
                    id: 'fluent-icons-alt',
                    path: './theme/alt.json',
                },
            ],
        });

        const result = readProductIconThemes(pkg, p => `file:///ext/${p.replace(/^\.\//, '')}`, m => warnings.push(m));
        assert.equal(warnings.length, 0);
        assert.deepEqual(result, [
            {
                id: 'fluent-icons',
                label: 'Fluent Icons',
                description: 'Fluent UI icons',
                uri: 'file:///ext/theme/fluent-icons.json',
            },
            {
                id: 'fluent-icons-alt',
                label: undefined,
                description: undefined,
                uri: 'file:///ext/theme/alt.json',
            },
        ]);
    });

    it('warns and skips malformed entries without failing valid ones', () => {
        const warnings: string[] = [];
        const pkg = createPackage({
            productIconThemes: [
                { id: '', path: './a.json' },
                { id: 'missing-path' },
                { id: 'valid-theme', label: 'Valid', path: './valid.json' },
            ],
        });

        const result = readProductIconThemes(pkg, p => `file:///ext/${p}`, m => warnings.push(m));
        assert.equal(warnings.length, 2);
        assert.equal(result?.length, 1);
        assert.equal(result?.[0].id, 'valid-theme');
    });

    it('extracts productIconThemes via getProductIconThemeContributions', () => {
        assert.equal(getProductIconThemeContributions(undefined), undefined);
        assert.equal(getProductIconThemeContributions({}), undefined);
        const themes = [{ id: 'my-theme', uri: 'file:///ext/theme.json' }];
        assert.deepEqual(getProductIconThemeContributions({ productIconThemes: themes } as never), themes);
    });

    it('encodes plugin asset path segments without altering slashes', () => {
        assert.equal(encodePluginAssetPath('theme/my icons/font #1.woff2'), 'theme/my%20icons/font%20%231.woff2');
        assert.equal(encodePluginAssetPath('/theme//icons.ttf'), 'theme/icons.ttf');
    });
});
