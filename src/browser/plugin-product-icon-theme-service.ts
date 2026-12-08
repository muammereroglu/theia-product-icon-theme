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
import { Endpoint } from '@theia/core/lib/browser/endpoint';
import { SecondaryWindowService } from '@theia/core/lib/browser/window/secondary-window-service';
import { Disposable, DisposableCollection } from '@theia/core/lib/common/disposable';
import { ILogger } from '@theia/core/lib/common/logger';
import URI from '@theia/core/lib/common/uri';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { FileChangeType } from '@theia/filesystem/lib/common/files';
import { DeployedPlugin, getPluginId } from '@theia/plugin-ext/lib/common/plugin-protocol';
import {
    encodePluginAssetPath,
    HOSTED_PLUGINS_BASE_PATH,
    ProductIconThemeContribution,
} from '../common/product-icon-theme-protocol.js';
import {
    bytesToBase64DataUrl,
    generateProductIconThemeCSS,
    parseProductIconThemeDocument,
    ProductIconDefinition,
    ProductIconFontDefinition,
    ProductIconThemeDocument,
} from './product-icon-theme-document.js';
import { ProductIconThemeMonacoBridge } from './product-icon-theme-monaco-bridge.js';
import { ProductIconTheme, ProductIconThemeService } from './product-icon-theme-service.js';

export const PluginProductIconThemeFactory = Symbol('PluginProductIconThemeFactory');
export type PluginProductIconThemeFactory = (definition: PluginProductIconThemeDefinition) => PluginProductIconTheme;

@injectable()
export class PluginProductIconThemeDefinition {
    readonly id: string;
    readonly label: string;
    readonly description?: string;
    readonly uri: string;
    readonly pluginId: string;
    readonly packageUri: string;
}

@injectable()
export class PluginProductIconTheme extends PluginProductIconThemeDefinition implements ProductIconTheme, Disposable {

    @inject(FileService)
    protected readonly fileService: FileService;

    @inject(PluginProductIconThemeDefinition)
    protected readonly definition: PluginProductIconThemeDefinition;

    @inject(SecondaryWindowService)
    protected readonly secondaryWindowService: SecondaryWindowService;

    @inject(ProductIconThemeMonacoBridge) @optional()
    protected readonly monacoBridge?: ProductIconThemeMonacoBridge;

    @inject(ILogger) @named('product-icon-theme:PluginProductIconTheme')
    protected readonly logger: ILogger;

    protected packageRootUri: URI;
    protected locationUri: URI;
    protected themeDocument: ProductIconThemeDocument | undefined;
    protected styleSheetContent: string | undefined;

    protected readonly toDeactivate = new DisposableCollection();
    protected readonly toUnload = new DisposableCollection();
    protected readonly toDisposeStyleElement = new DisposableCollection();
    protected readonly toDispose = new DisposableCollection(this.toDeactivate, this.toDisposeStyleElement, this.toUnload);
    protected readonly styleElements = new Map<Window, Disposable>();

    @postConstruct()
    protected init(): void {
        Object.assign(this, this.definition);
        this.packageRootUri = new URI(this.packageUri);
        this.locationUri = new URI(this.uri).parent;
        this.toDispose.push(this.secondaryWindowService.onWindowLoaded(win => this.addStyleElement(win)));
        this.toDispose.push(this.secondaryWindowService.onWindowClosed(win => this.styleElements.get(win)?.dispose()));
    }

    dispose(): void {
        this.toDispose.dispose();
    }

    activate(): Disposable {
        if (!this.toDeactivate.disposed) {
            return this.toDeactivate;
        }
        const registryListener = this.monacoBridge?.onDidIconRegistryChange(() => this.regenerateStyleSheet()) ?? Disposable.NULL;
        this.toDeactivate.push(Disposable.create(() => {
            registryListener.dispose();
            this.monacoBridge?.applyProductIconTheme(undefined);
        }));
        this.doActivate();
        return this.toDeactivate;
    }

    protected async doActivate(): Promise<void> {
        try {
            await this.load();
        } catch (err) {
            this.logger.error(`Failed to load product icon theme '${this.id}' from '${this.uri}'.`, err);
            return;
        }
        if (this.toDeactivate.disposed) {
            return;
        }
        this.updateStyleElement();
        this.monacoBridge?.applyProductIconTheme(this.themeDocument);
    }

    protected readonly reload = debounce(() => {
        this.toUnload.dispose();
        this.doActivate();
    }, 50);

    protected regenerateStyleSheet(): void {
        if (this.toDeactivate.disposed || !this.themeDocument) {
            return;
        }
        this.styleSheetContent = generateProductIconThemeCSS(this.themeDocument, this.monacoBridge?.getIconRegistry());
        this.updateStyleElement();
    }

    protected updateStyleElement(): void {
        this.toDisposeStyleElement.dispose();
        if (this.toDeactivate.disposed || !this.styleSheetContent) {
            return;
        }
        this.addStyleElement(window);
        this.secondaryWindowService.getWindows().forEach(win => this.addStyleElement(win));
    }

    protected addStyleElement(win: Window): void {
        this.styleElements.get(win)?.dispose();
        if (this.toDeactivate.disposed || !this.styleSheetContent) {
            return;
        }
        const styleElement = win.document.createElement('style');
        styleElement.className = 'theia-product-icon-theme';
        styleElement.textContent = this.styleSheetContent;
        win.document.head.appendChild(styleElement);

        const toRemove = Disposable.create(() => {
            styleElement.remove();
            this.styleElements.delete(win);
        });
        this.styleElements.set(win, toRemove);
        this.toDisposeStyleElement.push(toRemove);
        this.toDeactivate.push(toRemove);
    }

    protected async load(): Promise<void> {
        if (this.themeDocument !== undefined && this.styleSheetContent !== undefined) {
            return;
        }
        this.toUnload.push(Disposable.create(() => {
            this.themeDocument = undefined;
            this.styleSheetContent = undefined;
        }));

        const uri = new URI(this.uri);
        const result = await this.fileService.read(uri);
        const content = result.value;

        const toUnwatch = this.fileService.watch(uri);
        if (this.toUnload.disposed) {
            toUnwatch.dispose();
        } else {
            this.toUnload.push(toUnwatch);
            this.toUnload.push(this.fileService.onDidFilesChange(e => {
                if (e.contains(uri, FileChangeType.ADDED) || e.contains(uri, FileChangeType.UPDATED)) {
                    this.reload();
                }
            }));
        }

        const { document, warnings } = parseProductIconThemeDocument(
            content,
            `${this.pluginId}-${this.id}`,
            fontPath => this.toPluginAssetUrl(fontPath)
        );
        if (warnings.length > 0) {
            this.logger.warn(`Warnings processing product icon theme '${this.id}' (${this.uri}):\n${warnings.join('\n')}`);
        }
        const resolvedDocument = await this.inlineFontSources(document);
        this.themeDocument = resolvedDocument;
        this.styleSheetContent = generateProductIconThemeCSS(resolvedDocument, this.monacoBridge?.getIconRegistry());
    }

    protected async inlineFontSources(document: ProductIconThemeDocument): Promise<ProductIconThemeDocument> {
        const updatedFonts = new Map<string, ProductIconFontDefinition>();
        for (const [fontId, fontDef] of document.fonts.entries()) {
            const updatedSrc = await Promise.all(fontDef.src.map(async src => {
                const assetUri = this.resolveContainedAssetUri(src.sourcePath);
                if (!assetUri) {
                    return src;
                }
                try {
                    const fileContent = await this.fileService.readFile(assetUri);
                    return {
                        ...src,
                        url: bytesToBase64DataUrl(fileContent.value.buffer, src.format),
                    };
                } catch (err) {
                    this.logger.debug(`Falling back to HTTP URL for product icon font '${src.sourcePath}'.`, err);
                    return src;
                }
            }));
            updatedFonts.set(fontId, { ...fontDef, src: updatedSrc });
        }

        const updatedIconDefs = new Map<string, ProductIconDefinition>();
        for (const [iconId, iconDef] of document.iconDefinitions.entries()) {
            const updatedFont = updatedFonts.get(iconDef.font.id) ?? iconDef.font;
            updatedIconDefs.set(iconId, {
                fontCharacter: iconDef.fontCharacter,
                font: updatedFont,
            });
        }
        return {
            fonts: updatedFonts,
            iconDefinitions: updatedIconDefs,
        };
    }

    protected resolveContainedAssetUri(assetPath: string): URI | undefined {
        if (!assetPath) {
            return undefined;
        }
        const assetUri = this.locationUri.resolve(assetPath);
        const relativePath = this.packageRootUri.path.relative(assetUri.path.normalize());
        if (!relativePath) {
            return undefined;
        }
        return assetUri;
    }

    protected toPluginAssetUrl(assetPath: string): string | undefined {
        const assetUri = this.resolveContainedAssetUri(assetPath);
        if (!assetUri) {
            return undefined;
        }
        const relativePath = this.packageRootUri.path.relative(assetUri.path.normalize());
        if (!relativePath) {
            return undefined;
        }
        return new Endpoint({
            path: `${HOSTED_PLUGINS_BASE_PATH}/${this.pluginId}/${encodePluginAssetPath(relativePath.normalize().toString())}`
        }).getRestUrl().toString();
    }
}

@injectable()
export class PluginProductIconThemeService {

    @inject(ProductIconThemeService)
    protected readonly productIconThemeService: ProductIconThemeService;

    @inject(PluginProductIconThemeFactory)
    protected readonly productIconThemeFactory: PluginProductIconThemeFactory;

    protected readonly extensionThemes = new Map<string, ProductIconThemeContribution[]>();

    get isNativeSupportDetected(): boolean {
        return this.productIconThemeService.isNativeSupportDetected;
    }

    register(contribution: ProductIconThemeContribution, plugin: DeployedPlugin): Disposable {
        if (this.productIconThemeService.isNativeSupportDetected) {
            return Disposable.NULL;
        }
        const pluginId = getPluginId(plugin.metadata.model);
        const extensionId = plugin.metadata.model.id.toLowerCase();
        const packageUri = plugin.metadata.model.packageUri;
        const productIconTheme = this.productIconThemeFactory({
            id: contribution.id,
            label: contribution.label || new URI(contribution.uri).path.base,
            description: contribution.description,
            uri: contribution.uri,
            pluginId,
            packageUri,
        });

        const existing = this.extensionThemes.get(extensionId) ?? [];
        existing.push(contribution);
        this.extensionThemes.set(extensionId, existing);

        return new DisposableCollection(
            productIconTheme,
            this.productIconThemeService.register(productIconTheme),
            Disposable.create(() => {
                const list = this.extensionThemes.get(extensionId);
                if (list) {
                    const idx = list.indexOf(contribution);
                    if (idx !== -1) {
                        list.splice(idx, 1);
                    }
                    if (list.length === 0) {
                        this.extensionThemes.delete(extensionId);
                    }
                }
            })
        );
    }

    getExtensionProductIconThemes(extensionId: string): ProductIconThemeContribution[] {
        return this.extensionThemes.get(extensionId.toLowerCase()) ?? [];
    }
}
