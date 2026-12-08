/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { Disposable } from '@theia/core/lib/common/disposable';
import { IconRegistryLike, ProductIconThemeDocument } from './product-icon-theme-document.js';

export const ProductIconThemeMonacoBridge = Symbol('ProductIconThemeMonacoBridge');

export interface ProductIconThemeMonacoBridge {
    getIconRegistry(): IconRegistryLike | undefined;
    onDidIconRegistryChange(listener: () => void): Disposable;
    applyProductIconTheme(document?: ProductIconThemeDocument): void;
}
