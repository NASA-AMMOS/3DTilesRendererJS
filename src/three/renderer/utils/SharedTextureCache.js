import { Texture } from 'three';

// image urls handled by the cache, excluding embedded data and blob uris
const SHARED_IMAGE_REGEX = /^(?!data:|blob:).*\.(png|jpe?g|webp|avif|gif|bmp)([?#].*)?$/i;

// resolves "." and ".." segments so an image referenced from different tile folders uses the same key
function normalizeUrl( url ) {

	try {

		const base = typeof location !== 'undefined' ? location.href : undefined;
		return new URL( url, base ).href;

	} catch {

		return url;

	}

}

// ImageBitmapLoader returns the image itself rather than a texture
function toTexture( result ) {

	if ( result.isTexture ) {

		return result;

	}

	const texture = new Texture( result );
	texture.needsUpdate = true;
	return texture;

}

// GLTFLoader plugin that loads external images through the shared texture cache using the image loader GLTFLoader
// selected, so its browser checks and request settings apply. Images with a registered handler don't use it.
export class GLTFSharedTexturesPlugin {

	constructor( parser, cache ) {

		this.name = 'SHARED_TEXTURES';

		const { textureLoader } = parser;
		parser.textureLoader = {
			load( url, onLoad, onProgress, onError ) {

				if ( SHARED_IMAGE_REGEX.test( url ) ) {

					cache.load( url, textureLoader, onLoad, onError );

				} else {

					textureLoader.load( url, result => onLoad( toTexture( result ) ), onProgress, onError );

				}

			},
		};

	}

}

// Loads each image url once and returns clones of the texture so tiles share a single texture source. Tiles lock
// the textures they use once loaded and release them when disposed, and locking a texture again has no effect.
// A parsing tile may hold clones it has not locked yet, so unused images are only closed once no tiles are parsing.
export class SharedTextureCache {

	constructor() {

		this.cache = new Map();
		this.sources = new WeakMap();
		this.activeParses = 0;
		this.unused = new Set();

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

			entry = { url, locked: new Set(), promise: null };
			entry.promise = loader.loadAsync( url ).then( result => {

				const texture = toTexture( result );
				this.sources.set( texture.source, entry );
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

			entry.locked.add( texture );
			this.unused.delete( entry );

		}

	}

	// releases the texture, returning true if it does not use a cached image and the caller should close it
	releaseTexture( texture ) {

		const entry = this.sources.get( texture.source );
		if ( ! entry ) {

			return true;

		}

		entry.locked.delete( texture );
		if ( entry.locked.size === 0 ) {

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
