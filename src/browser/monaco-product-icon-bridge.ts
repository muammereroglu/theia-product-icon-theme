/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { injectable } from '@theia/core/shared/inversify';
import { Disposable } from '@theia/core/lib/common/disposable';
import { URI as MonacoURI } from '@theia/monaco-editor-core/esm/vs/base/common/uri.js';
import { StandaloneServices } from '@theia/monaco-editor-core/esm/vs/editor/standalone/browser/standaloneServices.js';
import { IStandaloneThemeService } from '@theia/monaco-editor-core/esm/vs/editor/standalone/common/standaloneTheme.js';
import { UnthemedProductIconTheme } from '@theia/monaco-editor-core/esm/vs/platform/theme/browser/iconsStyleSheet.js';
import { getIconRegistry, IconContribution, IconDefinition } from '@theia/monaco-editor-core/esm/vs/platform/theme/common/iconRegistry.js';
import { IProductIconTheme } from '@theia/monaco-editor-core/esm/vs/platform/theme/common/themeService.js';
import {
    IconRegistryContributionLike,
    IconRegistryLike,
    ProductIconThemeDocument,
    resolveIconDefinitionFromDocument,
} from './product-icon-theme-document.js';
import { ProductIconThemeMonacoBridge } from './product-icon-theme-monaco-bridge.js';

interface MutableStandaloneThemeService {
    _builtInProductIconTheme?: IProductIconTheme;
    _onProductIconThemeChange?: { fire(theme: IProductIconTheme): void };
}

/**
 * Isolated, defensive implementation of {@link ProductIconThemeMonacoBridge}.
 * Every call is guarded so Monaco uplifts or absent editor services never break DOM icon theming.
 */
@injectable()
export class MonacoProductIconThemeBridgeImpl implements ProductIconThemeMonacoBridge {

    getIconRegistry(): IconRegistryLike | undefined {
        try {
            const registry = getIconRegistry();
            if (registry && typeof registry.getIcons === 'function' && typeof registry.getIcon === 'function') {
                return registry;
            }
        } catch {
            // Ignore if Monaco icon registry is unavailable.
        }
        return undefined;
    }

    onDidIconRegistryChange(listener: () => void): Disposable {
        try {
            const registry = getIconRegistry();
            if (registry && typeof registry.onDidChange === 'function') {
                const sub = registry.onDidChange(listener);
                return Disposable.create(() => sub.dispose());
            }
        } catch {
            // Ignore if Monaco icon registry is unavailable.
        }
        return Disposable.NULL;
    }

    applyProductIconTheme(document?: ProductIconThemeDocument): void {
        try {
            const themeService = StandaloneServices.get(IStandaloneThemeService) as unknown as MutableStandaloneThemeService | undefined;
            if (!themeService || !themeService._onProductIconThemeChange) {
                return;
            }

            const fallbackTheme = new UnthemedProductIconTheme();
            if (!document) {
                themeService._builtInProductIconTheme = fallbackTheme;
                themeService._onProductIconThemeChange.fire(fallbackTheme);
                return;
            }

            const iconRegistry = this.getIconRegistry();
            const monacoTheme: IProductIconTheme = {
                getIcon(contribution: IconContribution): IconDefinition | undefined {
                    const resolved = resolveIconDefinitionFromDocument(
                        contribution as unknown as IconRegistryContributionLike,
                        document,
                        iconRegistry
                    );
                    if (resolved) {
                        return {
                            fontCharacter: resolved.fontCharacter,
                            font: {
                                id: resolved.font.cssFontFamily,
                                definition: {
                                    weight: resolved.font.weight,
                                    style: resolved.font.style,
                                    src: resolved.font.src.map(s => ({
                                        location: MonacoURI.parse(s.url),
                                        format: s.format,
                                    })),
                                },
                            },
                        };
                    }
                    return fallbackTheme.getIcon(contribution);
                }
            };

            themeService._builtInProductIconTheme = monacoTheme;
            themeService._onProductIconThemeChange.fire(monacoTheme);
        } catch {
            // Monaco standalone theme service may not be initialized or may differ across uplifts;
            // DOM stylesheet injection handles workbench icon theming independently.
        }
    }
}
