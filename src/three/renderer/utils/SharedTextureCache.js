import { ImageBitmapLoader, Texture, TextureLoader } from 'three';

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

// Reference counted cache of the textures loaded from image urls so tiles that reference the same image share a
// single texture source. Each tile parse locks the images it requests until it finishes, and the tile locks the
// textures it uses with "lockTextures" once loaded. The image is closed once every lock has been released.
export class SharedTextureCache {

	constructor( manager ) {

		this.loader = supportsImageBitmaps() ? new ImageBitmapLoader( manager ) : new TextureLoader( manager );
		this.cache = new Map();
		this.sources = new WeakMap();

	}

	// returns the cache entry for the image url, loading the image if needed, and locks it until "release" is called
	lock( url ) {

		url = normalizeUrl( url );

		let entry = this.cache.get( url );
		if ( ! entry ) {

			entry = { url, count: 0, promise: null };
			entry.promise = this.loader.loadAsync( url ).then( result => {

				// ImageBitmapLoader returns the image itself rather than a texture
				const texture = result.isTexture ? result : new Texture( result );
				this.sources.set( texture.source, entry );
				return texture;

			} );

			// remove a failed load so the image can be requested again
			entry.promise.catch( () => {

				if ( this.cache.get( url ) === entry ) {

					this.cache.delete( url );

				}

			} );

			this.cache.set( url, entry );

		}

		entry.count ++;
		return entry;

	}

	// releases a lock on the entry, closing the image once no locks remain
	release( entry ) {

		entry.count --;
		if ( entry.count === 0 ) {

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

		}

	}

	// locks the image used by each texture that shares a cached image
	lockTextures( textures ) {

		for ( let i = 0, l = textures.length; i < l; i ++ ) {

			const entry = this.sources.get( textures[ i ].source );
			if ( entry ) {

				entry.count ++;

			}

		}

	}

	// releases the image used by a texture, returning true if the texture does not share a cached image so the
	// caller should dispose of its image
	releaseTexture( texture ) {

		const entry = this.sources.get( texture.source );
		if ( ! entry ) {

			return true;

		}

		this.release( entry );
		return false;

	}

}
