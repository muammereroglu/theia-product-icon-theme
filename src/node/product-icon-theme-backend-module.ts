/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { ContainerModule } from '@theia/core/shared/inversify';
import { HostedPluginReader } from '@theia/plugin-ext/lib/hosted/node/plugin-reader';
import { ProductIconThemeHostedPluginReader } from './product-icon-theme-hosted-plugin-reader.js';

export default new ContainerModule((bind, _unbind, isBound, rebind) => {
    if (isBound(HostedPluginReader)) {
        rebind(HostedPluginReader).to(ProductIconThemeHostedPluginReader).inSingletonScope();
    } else {
        bind(HostedPluginReader).to(ProductIconThemeHostedPluginReader).inSingletonScope();
    }
});
