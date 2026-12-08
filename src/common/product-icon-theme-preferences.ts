/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { nls } from '@theia/core/lib/common/nls';
import { PreferenceSchema } from '@theia/core/lib/common/preferences/preference-schema';
import { PreferenceScope } from '@theia/core/lib/common/preferences/preference-scope';
import { DEFAULT_PRODUCT_ICON_THEME_ID, PRODUCT_ICON_THEME_PREFERENCE_KEY } from './product-icon-theme-protocol.js';

export function createProductIconThemePreferenceSchema(): PreferenceSchema {
    return {
        properties: {
            [PRODUCT_ICON_THEME_PREFERENCE_KEY]: {
                type: 'string',
                enum: [DEFAULT_PRODUCT_ICON_THEME_ID],
                enumItemLabels: [nls.localizeByDefault('Default')],
                default: DEFAULT_PRODUCT_ICON_THEME_ID,
                description: nls.localizeByDefault('Specifies the product icon theme used.'),
                scope: PreferenceScope.User,
            }
        }
    };
}
