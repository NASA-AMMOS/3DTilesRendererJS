import { ImageBitmapLoader, Texture, TextureLoader } from 'three';
import { DataCache } from '3d-tiles-renderer/core';

// image urls handled by the cache, excluding embedded data and blob uris
export const SHARED_IMAGE_REGEX = /^(?!data:|blob:).*\.(png|jpe?g|webp|avif|gif|bmp)([?#].*)?$/i;

// resolves "." and ".." segments so an image referenced from different tile folders uses the same key
function normalizeUrl( url ) {

	try {

		const base = typeof location !== 'undefined' ? location.href : undefined;
		return new URL( url, base ).href;

	} catch {

		return url;

	}

}

// Reference counted cache of the images loaded from urls so tiles that reference the same image share a
// single texture source. It is registered as a LoadingManager handler so every loader created with the
// manager, such as GLTFLoader for each tile format, loads images through it.
export class SharedTextureCache extends DataCache {

	constructor( manager ) {

		super();
		this.loader = typeof createImageBitmap !== 'undefined' ? new ImageBitmapLoader( manager ) : new TextureLoader( manager );
		this.sources = new WeakMap();
		this.activeLoads = 0;
		this._heldUrls = [];

	}

	// returns whether the given texture uses an image owned by the cache
	isShared( texture ) {

		return this.sources.has( texture.source );

	}

	// Images handed out while tiles load are held until no loads are running so they are not disposed
	// before the tile using them locks them with "lockTextures".
	beginLoad() {

		this.activeLoads ++;

	}

	endLoad() {

		this.activeLoads --;
		if ( this.activeLoads === 0 ) {

			this._heldUrls.forEach( url => this.release( url ) );
			this._heldUrls.length = 0;

		}

	}

	// locks each shared image used by the given textures once, returning the urls to release with the tile
	lockTextures( textures ) {

		const urls = new Set();
		textures.forEach( texture => {

			const url = this.sources.get( texture.source );
			if ( url ) {

				urls.add( url );

			}

		} );

		urls.forEach( url => this.lock( url ) );
		return Array.from( urls );

	}

	// LoadingManager handler function returning a texture that shares the cached image
	load( url, onLoad, onProgress, onError ) {

		url = normalizeUrl( url );
		this._heldUrls.push( url );
		Promise.resolve( this.lock( url ) )
			.then( texture => onLoad( texture.clone() ) )
			.catch( onError );

	}

	fetchItem( [ url ], signal ) {

		return this.loader.loadAsync( url ).then( result => {

			// ImageBitmapLoader returns the image itself rather than a texture
			const texture = result.isTexture ? result : new Texture( result );
			this.sources.set( texture.source, url );

			// the item was released while loading so dispose of it here since it is discarded
			if ( signal.aborted ) {

				this.disposeItem( texture );

			}

			return texture;

		} );

	}

	disposeItem( texture ) {

		if ( texture === null ) {

			return;

		}

		if ( texture.image instanceof ImageBitmap ) {

			texture.image.close();

		}

		this.sources.delete( texture.source );
		texture.dispose();

	}

}
