/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { ContainerModule } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { CommandContribution, MenuContribution } from '@theia/core/lib/common';
import { PluginContributionHandler } from '@theia/plugin-ext/lib/main/browser/plugin-contribution-handler';
import { MonacoProductIconThemeBridgeImpl } from './monaco-product-icon-bridge.js';
import {
    PluginProductIconTheme,
    PluginProductIconThemeDefinition,
    PluginProductIconThemeFactory,
    PluginProductIconThemeService,
} from './plugin-product-icon-theme-service.js';
import { ProductIconThemeContribution } from './product-icon-theme-contribution.js';
import { ProductIconThemeMonacoBridge } from './product-icon-theme-monaco-bridge.js';
import { ProductIconThemePluginContributionHandler } from './product-icon-theme-plugin-contribution-handler.js';
import { DefaultProductIconTheme, ProductIconThemeService } from './product-icon-theme-service.js';

export default new ContainerModule((bind, _unbind, isBound, rebind) => {
    bind(ProductIconThemeMonacoBridge).to(MonacoProductIconThemeBridgeImpl).inSingletonScope();
    bind(DefaultProductIconTheme).toSelf().inSingletonScope();
    bind(ProductIconThemeService).toSelf().inSingletonScope();

    bind(PluginProductIconTheme).toSelf();
    bind(PluginProductIconThemeFactory).toFactory(context => (definition: PluginProductIconThemeDefinition) => {
        const child = context.container.createChild();
        child.bind(PluginProductIconThemeDefinition).toConstantValue(definition);
        return child.get(PluginProductIconTheme);
    });
    bind(PluginProductIconThemeService).toSelf().inSingletonScope();

    if (isBound(PluginContributionHandler)) {
        rebind(PluginContributionHandler).to(ProductIconThemePluginContributionHandler).inSingletonScope();
    } else {
        bind(PluginContributionHandler).to(ProductIconThemePluginContributionHandler).inSingletonScope();
    }

    bind(ProductIconThemeContribution).toSelf().inSingletonScope();
    [CommandContribution, MenuContribution, FrontendApplicationContribution].forEach(serviceIdentifier =>
        bind(serviceIdentifier).toService(ProductIconThemeContribution)
    );
});
