/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import * as assert from 'node:assert/strict';
import { Disposable } from '@theia/core/lib/common/disposable';
import { PRODUCT_ICON_THEME_PREFERENCE_KEY } from '../common/product-icon-theme-protocol.js';
import { DefaultProductIconTheme, ProductIconThemeService } from './product-icon-theme-service.js';

interface MockPreferenceSchemaService {
    addedSchemas: unknown[];
    updatedProperties: string[];
    getSchemaProperty(key: string): Record<string, unknown> | undefined;
    addSchema(schema: unknown): Disposable;
    updateSchemaProperty(key: string, prop: unknown): void;
}

function createService(nativeSchemaExists: boolean): {
    service: ProductIconThemeService;
    schemaProvider: MockPreferenceSchemaService;
} {
    const schemaProperties = new Map<string, Record<string, unknown>>();
    if (nativeSchemaExists) {
        schemaProperties.set(PRODUCT_ICON_THEME_PREFERENCE_KEY, { type: 'string', default: 'Default' });
    }
    const schemaProvider: MockPreferenceSchemaService = {
        addedSchemas: [],
        updatedProperties: [],
        getSchemaProperty(key: string) {
            return schemaProperties.get(key);
        },
        addSchema(schema: { properties?: Record<string, Record<string, unknown>> }) {
            this.addedSchemas.push(schema);
            if (schema.properties) {
                for (const [k, v] of Object.entries(schema.properties)) {
                    schemaProperties.set(k, v);
                }
            }
            return Disposable.NULL;
        },
        updateSchemaProperty(key: string, prop: Record<string, unknown>) {
            this.updatedProperties.push(key);
            schemaProperties.set(key, prop);
        },
    };

    const service = new ProductIconThemeService();
    const internal = service as unknown as {
        defaultProductIconTheme: DefaultProductIconTheme;
        preferences: {
            isReady: boolean;
            ready: Promise<void>;
            get: () => undefined;
            updateValue: () => Promise<void>;
            onPreferencesChanged: () => Disposable;
        };
        schemaProvider: MockPreferenceSchemaService;
        logger: { info: () => void; warn: () => void };
        init: () => void;
    };
    internal.defaultProductIconTheme = new DefaultProductIconTheme();
    internal.preferences = {
        isReady: false,
        ready: Promise.resolve(),
        get: () => undefined,
        updateValue: async () => undefined,
        onPreferencesChanged: () => Disposable.NULL,
    };
    internal.schemaProvider = schemaProvider;
    internal.logger = { info: () => undefined, warn: () => undefined };
    internal.init();

    return { service, schemaProvider };
}

describe('ProductIconThemeService native-support detection', () => {
    it('registers workbench.productIconTheme schema when upstream Theia has no native support', () => {
        const { service, schemaProvider } = createService(false);
        assert.equal(service.isNativeSupportDetected, false);
        assert.equal(schemaProvider.addedSchemas.length, 1);
        assert.ok(schemaProvider.getSchemaProperty(PRODUCT_ICON_THEME_PREFERENCE_KEY));
    });

    it('defers to upstream Theia when workbench.productIconTheme is already registered', () => {
        const { service, schemaProvider } = createService(true);
        assert.equal(service.isNativeSupportDetected, true);
        assert.equal(schemaProvider.addedSchemas.length, 0);

        // Registering a theme while native support is detected is a safe no-op
        const reg = service.register({
            id: 'custom-theme',
            label: 'Custom Theme',
            activate: () => Disposable.NULL,
        });
        assert.equal(typeof reg.dispose, 'function');
        assert.equal(service.getDefinition('custom-theme'), undefined);
    });
});
