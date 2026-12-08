/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { inject, injectable } from '@theia/core/shared/inversify';
import { PluginContribution, PluginPackage } from '@theia/plugin-ext/lib/common/plugin-protocol';
import { HostedPluginReader } from '@theia/plugin-ext/lib/hosted/node/plugin-reader';
import { PluginUriFactory } from '@theia/plugin-ext/lib/hosted/node/scanners/plugin-uri-factory';
import {
    getProductIconThemeContributions,
    ProductIconThemePluginContribution,
    readProductIconThemes,
} from '../common/product-icon-theme-protocol.js';

@injectable()
export class ProductIconThemeHostedPluginReader extends HostedPluginReader {

    @inject(PluginUriFactory)
    protected readonly pluginUriFactory: PluginUriFactory;

    override async readContribution(plugin: PluginPackage): Promise<PluginContribution | undefined> {
        const contributions = await super.readContribution(plugin);
        // Defer to upstream Theia if a future release natively parses contributes.productIconThemes.
        if (getProductIconThemeContributions(contributions)) {
            return contributions;
        }
        const productIconThemes = readProductIconThemes(
            plugin,
            relativePath => this.pluginUriFactory.createUri(plugin, relativePath).toString(),
            message => this.logger.warn(message)
        );
        if (!productIconThemes) {
            return contributions;
        }
        const extended: ProductIconThemePluginContribution = contributions ?? {};
        extended.productIconThemes = productIconThemes;
        return extended;
    }
}
