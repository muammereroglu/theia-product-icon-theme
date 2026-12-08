/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { inject, injectable, optional } from '@theia/core/shared/inversify';
import debounce from '@theia/core/shared/lodash.debounce';
import {
    CommonCommands,
    CommonMenus,
    FrontendApplicationContribution,
    QuickInputService,
    QuickPickItem,
} from '@theia/core/lib/browser';
import {
    Command,
    CommandContribution,
    CommandRegistry,
    MenuContribution,
    MenuModelRegistry,
    nls,
} from '@theia/core/lib/common';
import { DEFAULT_PRODUCT_ICON_THEME_ID } from '../common/product-icon-theme-protocol.js';
import { PluginProductIconThemeService } from './plugin-product-icon-theme-service.js';
import { ProductIconTheme, ProductIconThemeDefinition, ProductIconThemeService } from './product-icon-theme-service.js';

/**
 * Matches `@theia/vsx-registry`'s `VSXExtensionsContextMenu.CONTRIBUTION` without requiring
 * a hard dependency on `@theia/vsx-registry`.
 */
const VSX_EXTENSIONS_CONTRIBUTION_MENU = ['extensions_context_menu', '4_contribution'];

/**
 * Structural subset of `@theia/vsx-registry`'s `VSXExtension` passed to extension context menu actions.
 */
export interface ExtensionContextItemLike {
    readonly id: string;
    readonly installed?: boolean;
    readonly disabled?: boolean;
    readonly uninstalled?: boolean;
}

export namespace ProductIconThemeCommands {
    export const SELECT_PRODUCT_ICON_THEME = Command.toDefaultLocalizedCommand({
        id: 'workbench.action.selectProductIconTheme',
        label: 'Product Icon Theme',
        category: CommonCommands.PREFERENCES_CATEGORY,
    });

    export const SET_EXTENSION_PRODUCT_ICON_THEME = Command.toDefaultLocalizedCommand({
        id: 'vsxExtensions.setProductIconTheme',
        label: 'Set Product Icon Theme',
    });
}

@injectable()
export class ProductIconThemeContribution implements CommandContribution, MenuContribution, FrontendApplicationContribution {

    @inject(ProductIconThemeService)
    protected readonly productIconThemes: ProductIconThemeService;

    @inject(PluginProductIconThemeService)
    protected readonly pluginProductIconThemeService: PluginProductIconThemeService;

    @inject(QuickInputService) @optional()
    protected readonly quickInputService?: QuickInputService;

    protected selectCommandRegistered = false;
    protected setExtensionCommandRegistered = false;

    onStop(): void {
        if (!this.productIconThemes.isNativeSupportDetected) {
            window.localStorage.setItem(ProductIconThemeService.STORAGE_KEY, this.productIconThemes.current);
        }
    }

    registerCommands(commands: CommandRegistry): void {
        if (this.productIconThemes.isNativeSupportDetected) {
            return;
        }

        if (!commands.getCommand(ProductIconThemeCommands.SELECT_PRODUCT_ICON_THEME.id)) {
            commands.registerCommand(ProductIconThemeCommands.SELECT_PRODUCT_ICON_THEME, {
                execute: () => this.selectProductIconTheme(),
            });
            this.selectCommandRegistered = true;
        }

        if (!commands.getCommand(ProductIconThemeCommands.SET_EXTENSION_PRODUCT_ICON_THEME.id)) {
            commands.registerCommand(ProductIconThemeCommands.SET_EXTENSION_PRODUCT_ICON_THEME, {
                isVisible: (extension?: ExtensionContextItemLike) => this.hasContributedProductIconThemes(extension),
                isEnabled: (extension?: ExtensionContextItemLike) => this.hasContributedProductIconThemes(extension),
                execute: (extension?: ExtensionContextItemLike) => {
                    if (!extension) {
                        return;
                    }
                    const contributed = this.pluginProductIconThemeService.getExtensionProductIconThemes(extension.id);
                    if (contributed.length === 1) {
                        const theme = this.productIconThemes.getDefinition(contributed[0].id);
                        if (theme) {
                            this.productIconThemes.setCurrent(theme as ProductIconTheme, true);
                        }
                    } else if (contributed.length > 1) {
                        const allowedIds = new Set(contributed.map(c => c.id));
                        const filtered = Array.from(this.productIconThemes.definitions).filter(def => allowedIds.has(def.id));
                        this.selectProductIconTheme(filtered);
                    }
                },
            });
            this.setExtensionCommandRegistered = true;
        }
    }

    registerMenus(menus: MenuModelRegistry): void {
        if (this.productIconThemes.isNativeSupportDetected) {
            return;
        }

        if (this.selectCommandRegistered) {
            menus.registerMenuAction(CommonMenus.FILE_SETTINGS_SUBMENU_THEME, {
                commandId: ProductIconThemeCommands.SELECT_PRODUCT_ICON_THEME.id,
            });

            menus.registerMenuAction(CommonMenus.MANAGE_SETTINGS_THEMES, {
                commandId: ProductIconThemeCommands.SELECT_PRODUCT_ICON_THEME.id,
                order: '2',
            });
        }

        if (this.setExtensionCommandRegistered) {
            menus.registerMenuAction(VSX_EXTENSIONS_CONTRIBUTION_MENU, {
                commandId: ProductIconThemeCommands.SET_EXTENSION_PRODUCT_ICON_THEME.id,
                label: nls.localizeByDefault('Set Product Icon Theme'),
                order: '0',
            });
        }
    }

    protected hasContributedProductIconThemes(extension?: ExtensionContextItemLike): boolean {
        if (!extension || typeof extension.id !== 'string' || !extension.installed || extension.disabled || extension.uninstalled) {
            return false;
        }
        return this.pluginProductIconThemeService.getExtensionProductIconThemes(extension.id).length > 0;
    }

    protected selectProductIconTheme(definitions?: ProductIconThemeDefinition[]): void {
        let resetTo: ProductIconTheme | undefined = this.productIconThemes.getCurrent();
        const setTheme = (id: string, persist: boolean): void => {
            const theme = this.productIconThemes.getDefinition(id);
            if (theme) {
                this.productIconThemes.setCurrent(theme as ProductIconTheme, persist);
            }
        };
        const previewTheme = debounce(setTheme, 200);

        const source = definitions ?? Array.from(this.productIconThemes.definitions);
        let items: Array<QuickPickItem & { id: string }> = source.map(productIconTheme => ({
            id: productIconTheme.id,
            label: productIconTheme.label,
            description: productIconTheme.description,
        }));
        items = items.sort((a, b) => {
            if (a.id === DEFAULT_PRODUCT_ICON_THEME_ID) {
                return -1;
            }
            if (b.id === DEFAULT_PRODUCT_ICON_THEME_ID) {
                return 1;
            }
            return (a.label ?? '').localeCompare(b.label ?? '');
        });

        this.quickInputService?.showQuickPick(items, {
            placeholder: nls.localizeByDefault('Select Product Icon Theme'),
            activeItem: items.find(item => item.id === resetTo?.id),
            onDidChangeSelection: (_, selectedItems) => {
                if (selectedItems.length > 0) {
                    resetTo = undefined;
                    setTheme(selectedItems[0].id, true);
                }
            },
            onDidChangeActive: (_, activeItems) => {
                if (activeItems.length > 0) {
                    previewTheme(activeItems[0].id, false);
                }
            },
            onDidHide: () => {
                previewTheme.cancel();
                if (resetTo) {
                    this.productIconThemes.setCurrent(resetTo, false);
                }
            },
        });
    }
}
