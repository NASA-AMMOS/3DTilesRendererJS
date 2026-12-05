import { LoadingManager } from 'three';
import { SHARED_IMAGE_REGEX } from './SharedTextureCache.js';

// Runs the callback with the loader's manager set to the given one, restoring it afterward. Used to parse with a
// pre-registered loader, which is created with a different manager, since three.js loaders read the manager
// synchronously when parsing.
export function withLoaderManager( loader, manager, callback ) {

	const loaderManager = loader.manager;
	loader.manager = manager;

	try {

		return callback();

	} finally {

		loader.manager = loaderManager;

	}

}

// LoadingManager used for a single tile parse. Loading events, handlers, and the url modifier fall back to the
// renderer's manager so user settings still apply, and images without a user handler are loaded through the shared
// texture cache, locked until the parse finishes and the tile has locked the textures it uses.
export class TileLoadingManager extends LoadingManager {

	constructor( manager, sharedTextures ) {

		super();

		this.manager = manager;
		this.sharedTextures = sharedTextures;
		this.urlModifier = null;
		this.entries = [];

		// functions are overridden here because LoadingManager assigns them in its constructor
		const getHandler = this.getHandler;
		this.itemStart = url => manager.itemStart( url );
		this.itemEnd = url => manager.itemEnd( url );
		this.itemError = url => manager.itemError( url );
		this.abort = () => {

			manager.abort();
			return this;

		};

		this.setURLModifier = callback => {

			this.urlModifier = callback;
			return this;

		};

		this.resolveURL = url => {

			return this.urlModifier ? this.urlModifier( url ) : manager.resolveURL( url );

		};

		// handlers registered on the renderer's manager take precedence
		this.getHandler = file => {

			return manager.getHandler( file ) || getHandler.call( this, file );

		};

		this.addHandler( SHARED_IMAGE_REGEX, {
			load: ( url, onLoad, onProgress, onError ) => {

				const entry = sharedTextures.lock( url );
				this.entries.push( entry );
				entry.promise
					.then( texture => onLoad( texture.clone() ) )
					.catch( onError );

			},
		} );

	}

	get abortController() {

		return this.manager.abortController;

	}

	// releases the images requested during the parse
	dispose() {

		const { entries, sharedTextures } = this;
		for ( let i = 0, l = entries.length; i < l; i ++ ) {

			sharedTextures.release( entries[ i ] );

		}

		entries.length = 0;

	}

}
