import { ImageBitmapLoader, Loader, Texture, TextureLoader } from 'three';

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

// Loader registered as a LoadingManager handler that loads images through the shared texture cache, using the given
// manager and this loader's request settings when the image is not cached yet.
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

// Cache shared by all tiles renderers that loads each image url once and returns clones of the texture so tiles
// that reference the same image share a single texture source. Each renderer registers a "SharedImageLoader" as
// the handler for image urls. Tiles count the textures they use with "lockTextures" once loaded and release them
// with "releaseTexture" when disposed.
//
// The handler cannot tell which tile an image is requested for, so a tile that is still parsing may hold clones
// that are not counted yet. Images that no counted texture uses are only disposed once no tiles are parsing,
// which also disposes of images requested by tiles whose parse failed.
export class SharedTextureCache {

	constructor() {

		this.cache = new Map();
		this.sources = new WeakMap();
		this.activeParses = 0;
		this.unused = new Set();

	}

	// called around each tile parse so unused images are not disposed while tiles may hold uncounted clones
	beginParse() {

		this.activeParses ++;

	}

	endParse() {

		this.activeParses --;
		this.disposeUnused();

	}

	// calls "onLoad" with a clone of the cached texture for the url, loading the image with the given loader if it
	// is not cached yet
	load( url, loader, onLoad, onError ) {

		url = normalizeUrl( url );

		let entry = this.cache.get( url );
		if ( ! entry ) {

			entry = { url, count: 0, promise: null };
			entry.promise = loader.loadAsync( url ).then( result => {

				// ImageBitmapLoader returns the image itself rather than a texture
				const texture = result.isTexture ? result : new Texture( result );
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

	// counts each texture that uses a cached image
	lockTextures( textures ) {

		for ( let i = 0, l = textures.length; i < l; i ++ ) {

			const entry = this.sources.get( textures[ i ].source );
			if ( entry ) {

				entry.count ++;
				this.unused.delete( entry );

			}

		}

	}

	// releases a counted texture, returning true if the texture does not use a cached image so the caller
	// should dispose of its image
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

	// removes and closes the images no counted texture uses if no tiles are parsing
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
