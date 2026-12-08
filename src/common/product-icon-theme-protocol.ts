/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { PluginContribution, PluginPackage } from '@theia/plugin-ext/lib/common/plugin-protocol';

export const PRODUCT_ICON_THEME_PREFERENCE_KEY = 'workbench.productIconTheme';
export const DEFAULT_PRODUCT_ICON_THEME_ID = 'Default';
export const HOSTED_PLUGINS_BASE_PATH = 'hostedPlugin';

export interface ProductIconThemePackageContribution {
    id: string;
    label?: string;
    description?: string;
    path: string;
}

export interface ProductIconThemeContribution {
    id: string;
    label?: string;
    description?: string;
    uri: string;
}

export interface ProductIconThemePluginContribution extends PluginContribution {
    productIconThemes?: ProductIconThemeContribution[];
}

export function encodePluginAssetPath(relativePath: string): string {
    return relativePath
        .split('/')
        .filter(segment => segment.length > 0)
        .map(segment => encodeURIComponent(segment))
        .join('/');
}

export function getProductIconThemeContributions(contributions: PluginContribution | undefined): ProductIconThemeContribution[] | undefined {
    const productIconThemes = (contributions as ProductIconThemePluginContribution | undefined)?.productIconThemes;
    return Array.isArray(productIconThemes) && productIconThemes.length > 0 ? productIconThemes : undefined;
}

export function readProductIconThemes(
    pck: PluginPackage,
    resolveUri: (relativePath: string) => string,
    onWarn: (message: string) => void
): ProductIconThemeContribution[] | undefined {
    const rawContributes = pck.contributes as { productIconThemes?: unknown } | undefined;
    const rawThemes = rawContributes?.productIconThemes;
    if (!Array.isArray(rawThemes)) {
        return undefined;
    }

    const result: ProductIconThemeContribution[] = [];
    for (const entry of rawThemes) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const contribution = entry as Partial<ProductIconThemePackageContribution>;
        if (typeof contribution.id !== 'string' || !contribution.id) {
            onWarn(`Expected non-empty string in \`contributes.productIconThemes.id\`. Provided value: ${String(contribution.id)}`);
            continue;
        }
        if (typeof contribution.path !== 'string' || !contribution.path) {
            onWarn(`Expected non-empty string in \`contributes.productIconThemes.path\`. Provided value: ${String(contribution.path)}`);
            continue;
        }
        result.push({
            id: contribution.id,
            uri: resolveUri(contribution.path),
            label: typeof contribution.label === 'string' && contribution.label ? contribution.label : undefined,
            description: typeof contribution.description === 'string' ? contribution.description : undefined,
        });
    }
    return result.length > 0 ? result : undefined;
}
