import { ImageBitmapLoader, Loader, Texture, TextureLoader } from 'three';
import { DEFAULT_MEMORY_TRACKER } from '3d-tiles-renderer/core';
import { getTextureByteLength } from './MemoryUtils.js';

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

// matches the GLTFLoader image loader choice, which avoids image bitmaps in older Safari and Firefox versions
function supportsImageBitmaps() {

	if ( typeof createImageBitmap === 'undefined' ) {

		return false;

	}

	if ( typeof navigator !== 'undefined' ) {

		const { userAgent } = navigator;
		const safariMatch = userAgent.match( /Version\/(\d+)/ );
		if ( /^((?!chrome|android).)*safari/i.test( userAgent ) && safariMatch && parseInt( safariMatch[ 1 ], 10 ) < 17 ) {

			return false;

		}

		const firefoxMatch = userAgent.match( /Firefox\/([0-9]+)\./ );
		if ( firefoxMatch && parseInt( firefoxMatch[ 1 ], 10 ) < 98 ) {

			return false;

		}

	}

	return true;

}

// LoadingManager handler that loads images through the shared texture cache with its manager and request settings
export class SharedImageLoader extends Loader {

	constructor( manager, cache ) {

		super( manager );

		this.cache = cache;
		this.imageLoader = supportsImageBitmaps() ? new ImageBitmapLoader( manager ) : new TextureLoader( manager );

	}

	load( url, onLoad, onProgress, onError ) {

		const { imageLoader } = this;
		imageLoader.setRequestHeader( this.requestHeader );
		imageLoader.setCrossOrigin( this.crossOrigin );
		this.cache.load( url, imageLoader, onLoad, onError );

	}

}

// Loads each image url once and returns clones of the texture so tiles share a single texture source. Tiles lock
// the textures they use once loaded and release them when disposed. A parsing tile may hold clones it has not
// locked yet, so unused images are only closed once no tiles are parsing.
export class SharedTextureCache {

	constructor() {

		this.cache = new Map();
		this.sources = new WeakMap();
		this.activeParses = 0;
		this.unused = new Set();
		this.memoryTracker = DEFAULT_MEMORY_TRACKER;

	}

	// called around each tile parse
	beginParse() {

		this.activeParses ++;

	}

	endParse() {

		this.activeParses --;
		this.disposeUnused();

	}

	// calls "onLoad" with a clone of the cached texture, loading it with the given loader if needed
	load( url, loader, onLoad, onError ) {

		url = normalizeUrl( url );

		let entry = this.cache.get( url );
		if ( ! entry ) {

			entry = { url, count: 0, promise: null };
			entry.promise = loader.loadAsync( url ).then( result => {

				// ImageBitmapLoader returns the image itself rather than a texture
				const texture = result.isTexture ? result : new Texture( result );
				this.sources.set( texture.source, entry );
				this.memoryTracker.set( entry, getTextureByteLength( texture ) );
				return texture;

			} );

			this.cache.set( url, entry );
			this.unused.add( entry );

		}

		entry.promise
			.then( texture => onLoad( texture.clone() ) )
			.catch( error => {

				// remove the failed load so the image can be requested again
				if ( this.cache.get( url ) === entry ) {

					this.cache.delete( url );
					this.unused.delete( entry );

				}

				onError( error );

			} );

	}

	// locks the cached image used by the texture, if any
	lockTexture( texture ) {

		const entry = this.sources.get( texture.source );
		if ( entry ) {

			entry.count ++;
			this.unused.delete( entry );

		}

	}

	// releases the texture, returning true if it does not use a cached image and the caller should close it
	releaseTexture( texture ) {

		const entry = this.sources.get( texture.source );
		if ( ! entry ) {

			return true;

		}

		entry.count --;
		if ( entry.count === 0 ) {

			this.unused.add( entry );
			this.disposeUnused();

		}

		return false;

	}

	// closes the images no locked texture uses if no tiles are parsing
	disposeUnused() {

		if ( this.activeParses !== 0 ) {

			return;

		}

		this.unused.forEach( entry => {

			if ( this.cache.get( entry.url ) === entry ) {

				this.cache.delete( entry.url );

			}

			entry.promise
				.then( texture => {

					this.memoryTracker.delete( entry );
					if ( texture.image instanceof ImageBitmap ) {

						texture.image.close();

					}

					texture.dispose();

				} )
				.catch( () => {} );

		} );

		this.unused.clear();

	}

}
