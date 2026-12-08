/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { inject, injectable } from '@theia/core/shared/inversify';
import { Disposable, DisposableCollection } from '@theia/core/lib/common/disposable';
import { DeployedPlugin } from '@theia/plugin-ext/lib/common/plugin-protocol';
import { PluginContributionHandler } from '@theia/plugin-ext/lib/main/browser/plugin-contribution-handler';
import { getProductIconThemeContributions } from '../common/product-icon-theme-protocol.js';
import { PluginProductIconThemeService } from './plugin-product-icon-theme-service.js';

@injectable()
export class ProductIconThemePluginContributionHandler extends PluginContributionHandler {

    @inject(PluginProductIconThemeService)
    protected readonly productIconThemeService: PluginProductIconThemeService;

    override handleContributions(clientId: string, plugin: DeployedPlugin): Disposable {
        const baseDisposable = super.handleContributions(clientId, plugin);
        if (this.productIconThemeService.isNativeSupportDetected) {
            return baseDisposable;
        }
        const productIconThemes = getProductIconThemeContributions(plugin.contributes);
        if (!productIconThemes) {
            return baseDisposable;
        }

        const toDispose = new DisposableCollection(baseDisposable);
        for (const productIconTheme of productIconThemes) {
            if (toDispose.disposed) {
                break;
            }
            try {
                toDispose.push(this.productIconThemeService.register(productIconTheme, plugin));
            } catch (e) {
                this.logger.error(`[${clientId}][${plugin.metadata.model.id}]: Failed to load 'productIconThemes.${productIconTheme.uri}' contribution.`, e);
            }
        }
        return toDispose;
    }
}
