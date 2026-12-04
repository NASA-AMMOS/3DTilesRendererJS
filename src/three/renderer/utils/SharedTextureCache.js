import { Texture } from 'three';
import { DataCache } from '3d-tiles-renderer/core';
import { getTextureByteLength } from './MemoryUtils.js';

// resolves "." and ".." segments so an image referenced from different tile folders uses the same key
function normalizeUrl( url ) {

	try {

		const base = typeof location !== 'undefined' ? location.href : undefined;
		return new URL( url, base ).href;

	} catch {

		return url;

	}

}

// Reference counted cache of the textures loaded from external image urls so tiles that reference the
// same image share a single texture source rather than each loading and storing their own copy.
export class SharedTextureCache extends DataCache {

	constructor() {

		super();
		this.sources = new WeakSet();
		this._loader = null;

	}

	// returns whether the given texture uses an image owned by the cache
	isShared( texture ) {

		return this.sources.has( texture.source );

	}

	// returns an object tracking the urls locked for a single tile, to be passed to "createGLTFPlugin"
	// and "releaseTileRefs"
	createTileRefs() {

		return { urls: [], released: false };

	}

	// returns a GLTFLoader plugin callback that loads external images through the cache for a tile
	createGLTFPlugin( refs ) {

		return parser => new GLTFSharedTexturesPlugin( parser, this, refs );

	}

	// releases the urls locked for a tile, including any locked later by loads that are still running
	releaseTileRefs( refs ) {

		refs.released = true;
		refs.urls.forEach( url => this.release( url ) );
		refs.urls.length = 0;

	}

	// locks the texture for the given url, loading it with the given loader if it is not cached yet
	lockTexture( url, loader ) {

		// "fetchItem" is called synchronously from "lock" so the loader is only needed during this call
		this._loader = loader;
		const result = this.lock( url );
		this._loader = null;
		return result;

	}

	fetchItem( [ url ], signal ) {

		return this._loader.loadAsync( url ).then( result => {

			// ImageBitmapLoader returns the image itself rather than a texture
			const texture = result.isTexture ? result : new Texture( result );
			this.sources.add( texture.source );

			// the item was released while loading so dispose of it here since it is discarded
			if ( signal.aborted ) {

				this.disposeItem( texture );

			}

			return texture;

		} );

	}

	getMemoryUsage( texture ) {

		return getTextureByteLength( texture );

	}

	disposeItem( texture ) {

		if ( texture === null ) {

			return;

		}

		if ( texture.image instanceof ImageBitmap ) {

			texture.image.close();

		}

		texture.dispose();

	}

}

// GLTFLoader plugin that loads external images through the shared texture cache, giving each texture a
// clone that shares the cached image source
class GLTFSharedTexturesPlugin {

	constructor( parser, cache, refs ) {

		this.name = 'TILES_shared_textures';
		this.parser = parser;
		this.cache = cache;
		this.refs = refs;

	}

	loadTexture( textureIndex ) {

		const { parser, cache, refs } = this;
		const { json, options, textureLoader } = parser;
		const textureDef = json.textures[ textureIndex ];
		const sourceDef = json.images[ textureDef.source ];

		// leave embedded images, data uris, and urls with a loader registered on the manager to GLTFLoader
		if (
			! sourceDef || ! sourceDef.uri ||
			/^(data|blob):/.test( sourceDef.uri ) ||
			options.manager.getHandler( sourceDef.uri ) !== null
		) {

			return null;

		}

		const loader = {
			load( url, onLoad, onProgress, onError ) {

				// the tile was disposed while loading so its result is discarded
				if ( refs.released ) {

					onLoad( new Texture() );
					return;

				}

				url = normalizeUrl( url );
				refs.urls.push( url );
				Promise.resolve( cache.lockTexture( url, textureLoader ) )
					.then( texture => onLoad( texture.clone() ) )
					.catch( error => {

						if ( refs.released ) {

							onLoad( new Texture() );

						} else {

							onError( error );

						}

					} );

			},
		};

		return parser.loadTextureImage( textureIndex, textureDef.source, loader );

	}

}
