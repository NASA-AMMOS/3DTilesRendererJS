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

// LoadingManager handler that loads each image url once and returns clones of the texture so tiles that
// reference the same image share a single texture source. Tiles count the textures they use once loaded
// with "lockTextures", and the image is closed and removed from the cache once every counted texture is disposed.
export class SharedTextureCache {

	constructor( manager ) {

		this.loader = typeof createImageBitmap !== 'undefined' ? new ImageBitmapLoader( manager ) : new TextureLoader( manager );
		this.cache = new Map();
		this.sources = new WeakMap();

	}

	// LoadingManager handler function returning a clone of the cached texture that shares its image
	load( url, onLoad, onProgress, onError ) {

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

			this.cache.set( url, entry );

		}

		entry.promise
			.then( texture => onLoad( texture.clone() ) )
			.catch( error => {

				// remove the failed load so the image can be requested again
				if ( this.cache.get( url ) === entry ) {

					this.cache.delete( url );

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

			}

		}

	}

	// disposes of a tile texture, closing the shared image once no counted textures use it
	disposeTexture( texture ) {

		const entry = this.sources.get( texture.source );
		if ( entry ) {

			entry.count --;
			if ( entry.count === 0 ) {

				if ( this.cache.get( entry.url ) === entry ) {

					this.cache.delete( entry.url );

				}

				if ( texture.image instanceof ImageBitmap ) {

					texture.image.close();

				}

			}

		} else if ( texture.image instanceof ImageBitmap ) {

			texture.image.close();

		}

		texture.dispose();

	}

}
