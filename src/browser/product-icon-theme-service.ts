/********************************************************************************
 * Copyright (C) 2026 Muammer Eroglu and contributors.
 *
 * This program and the accompanying materials are made available under the
 * terms of the MIT License, which is available in the project root.
 *
 * SPDX-License-Identifier: MIT
 ********************************************************************************/

import { inject, injectable, named, optional, postConstruct } from '@theia/core/shared/inversify';
import debounce from '@theia/core/shared/lodash.debounce';
import { Disposable, DisposableCollection } from '@theia/core/lib/common/disposable';
import { Emitter, Event } from '@theia/core/lib/common/event';
import { ILogger } from '@theia/core/lib/common/logger';
import { nls } from '@theia/core/lib/common/nls';
import { PreferenceSchemaService } from '@theia/core/lib/common/preferences/preference-schema';
import { PreferenceService } from '@theia/core/lib/common/preferences/preference-service';
import { createProductIconThemePreferenceSchema } from '../common/product-icon-theme-preferences.js';
import { DEFAULT_PRODUCT_ICON_THEME_ID, PRODUCT_ICON_THEME_PREFERENCE_KEY } from '../common/product-icon-theme-protocol.js';
import { ProductIconThemeMonacoBridge } from './product-icon-theme-monaco-bridge.js';

export interface ProductIconThemeDefinition {
    readonly id: string;
    readonly label: string;
    readonly description?: string;
}

export interface ProductIconTheme extends ProductIconThemeDefinition {
    activate(): Disposable;
}

@injectable()
export class DefaultProductIconTheme implements ProductIconTheme {

    readonly id: string = DEFAULT_PRODUCT_ICON_THEME_ID;
    readonly label: string = nls.localizeByDefault('Default');
    readonly description: string = nls.localize('theia/productIconTheme/defaultDescription', 'Default product icons');

    @inject(ProductIconThemeMonacoBridge) @optional()
    protected readonly monacoBridge?: ProductIconThemeMonacoBridge;

    activate(): Disposable {
        this.monacoBridge?.applyProductIconTheme(undefined);
        return Disposable.NULL;
    }
}

@injectable()
export class ProductIconThemeService {

    static readonly STORAGE_KEY = 'productIconTheme';

    protected readonly onDidChangeEmitter = new Emitter<void>();
    readonly onDidChange: Event<void> = this.onDidChangeEmitter.event;

    protected readonly onDidChangeCurrentEmitter = new Emitter<string>();
    readonly onDidChangeCurrent: Event<string> = this.onDidChangeCurrentEmitter.event;

    protected readonly _productIconThemes = new Map<string, ProductIconTheme>();
    protected readonly toDeactivate = new DisposableCollection();
    protected activeTheme: ProductIconTheme;
    protected _nativeSupportDetected = false;

    @inject(DefaultProductIconTheme)
    protected readonly defaultProductIconTheme: DefaultProductIconTheme;

    @inject(PreferenceService)
    protected readonly preferences: PreferenceService;

    @inject(PreferenceSchemaService)
    protected readonly schemaProvider: PreferenceSchemaService;

    @inject(ILogger) @named('product-icon-theme:ProductIconThemeService')
    protected readonly logger: ILogger;

    /**
     * Returns `true` if upstream Eclipse Theia natively registered `workbench.productIconTheme`.
     * When `true`, this extension defers to Theia's built-in implementation to avoid conflicts on upgrades.
     */
    get isNativeSupportDetected(): boolean {
        return this._nativeSupportDetected;
    }

    get ids(): IterableIterator<string> {
        return this._productIconThemes.keys();
    }

    get definitions(): IterableIterator<ProductIconThemeDefinition> {
        return this._productIconThemes.values();
    }

    getDefinition(id: string): ProductIconThemeDefinition | undefined {
        return this._productIconThemes.get(id);
    }

    @postConstruct()
    protected init(): void {
        if (this.schemaProvider.getSchemaProperty(PRODUCT_ICON_THEME_PREFERENCE_KEY)) {
            this._nativeSupportDetected = true;
            this.activeTheme = this.defaultProductIconTheme;
            this.logger.info('Native Theia product icon theme support detected; deferring to built-in implementation.');
            return;
        }

        this.schemaProvider.addSchema(createProductIconThemePreferenceSchema());
        this.register(this.defaultProductIconTheme);
        this.setCurrent(this.defaultProductIconTheme, false);
        this.preferences.ready.then(() => {
            this.validateActiveTheme();
            this.updateProductIconThemePreference();
            this.preferences.onPreferencesChanged(changes => {
                if (changes.some(change => change.preferenceName === PRODUCT_ICON_THEME_PREFERENCE_KEY)) {
                    this.validateActiveTheme();
                }
            });
        });
    }

    register(productIconTheme: ProductIconTheme): Disposable {
        if (this._nativeSupportDetected) {
            return Disposable.NULL;
        }
        if (this._productIconThemes.has(productIconTheme.id)) {
            this.logger.warn(`Product icon theme '${productIconTheme.id}' has already been registered, skipping.`);
            return Disposable.NULL;
        }
        this._productIconThemes.set(productIconTheme.id, productIconTheme);
        this.onDidChangeEmitter.fire(undefined);
        this.validateActiveTheme();
        this.updateProductIconThemePreference();
        return Disposable.create(() => {
            this.unregister(productIconTheme.id);
            this.updateProductIconThemePreference();
        });
    }

    unregister(id: string): ProductIconTheme | undefined {
        const theme = this._productIconThemes.get(id);
        if (!theme) {
            return undefined;
        }
        this._productIconThemes.delete(id);
        this.onDidChangeEmitter.fire(undefined);
        if (id === this.getCurrent().id) {
            this.setCurrent(this.default, false);
        }
        return theme;
    }

    get current(): string {
        return this.getCurrent().id;
    }

    set current(id: string) {
        const newCurrent = this._productIconThemes.get(id);
        if (newCurrent && this.getCurrent().id !== newCurrent.id) {
            this.setCurrent(newCurrent);
        }
    }

    getCurrent(): ProductIconTheme {
        return this.activeTheme;
    }

    setCurrent(newCurrent: ProductIconTheme, persistSetting = true): void {
        if (this._nativeSupportDetected) {
            return;
        }
        if (newCurrent !== this.getCurrent()) {
            this.activeTheme = newCurrent;
            this.toDeactivate.dispose();
            this.toDeactivate.push(newCurrent.activate());
            this.onDidChangeCurrentEmitter.fire(newCurrent.id);
        }
        if (persistSetting) {
            this.preferences.updateValue(PRODUCT_ICON_THEME_PREFERENCE_KEY, newCurrent.id);
        }
    }

    protected getConfiguredTheme(): ProductIconTheme | undefined {
        const configuredId = this.preferences.get<string>(PRODUCT_ICON_THEME_PREFERENCE_KEY);
        if (!configuredId) {
            return this.default;
        }
        return this._productIconThemes.get(configuredId);
    }

    protected validateActiveTheme(): void {
        if (this.preferences.isReady) {
            const configured = this.getConfiguredTheme();
            if (configured && configured !== this.getCurrent()) {
                this.setCurrent(configured, false);
            }
        }
    }

    protected updateProductIconThemePreference = debounce(() => this.doUpdateProductIconThemePreference(), 500);

    protected doUpdateProductIconThemePreference(): void {
        const preference = this.schemaProvider.getSchemaProperty(PRODUCT_ICON_THEME_PREFERENCE_KEY);
        if (preference) {
            const sortedThemes = Array.from(this.definitions).sort((a, b) => {
                if (a.id === DEFAULT_PRODUCT_ICON_THEME_ID) {
                    return -1;
                }
                if (b.id === DEFAULT_PRODUCT_ICON_THEME_ID) {
                    return 1;
                }
                return a.label.localeCompare(b.label);
            });
            this.schemaProvider.updateSchemaProperty(PRODUCT_ICON_THEME_PREFERENCE_KEY, {
                ...preference,
                enum: sortedThemes.map(e => e.id),
                enumItemLabels: sortedThemes.map(e => e.label),
            });
        }
    }

    get default(): ProductIconTheme {
        return this.defaultProductIconTheme;
    }
}
