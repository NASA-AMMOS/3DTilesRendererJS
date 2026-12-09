/** @import { Tile } from '3d-tiles-renderer/core' */
import { ClassProperty } from './gltf/metadata/classes/ClassProperty.js';
import {
	initializeFromClass,
	isMatrixType,
	isVectorType,
} from './gltf/metadata/utilities/ClassPropertyHelpers.js';

/**
 * Plugin that reads the 3D Tiles 1.1 metadata stored in tileset JSON: tileset, tile, content and
 * group metadata conforming to the tileset's metadata schema. Group metadata is returned merged
 * with the content metadata by `getContentMetadata`. Values are resolved against the
 * schema class definitions, applying "noData", "default", "normalized", "offset", and "scale".
 * Vectors and matrices are returned as three.js vectors and matrices, and enums as their names.
 * Missing values without a "default" resolve to the type's zero value, like the glTF metadata
 * accessors.
 *
 * Register the plugin before the tileset loads so a schema referenced with "schemaUri" loads before
 * the tiles of its tileset are processed. When registered later, the tilesets that have already loaded
 * are read from then on, and until such a schema has loaded the metadata functions throw for the tiles
 * of its tileset. If a schema fails to load, a `load-error` event is dispatched on the `TilesRenderer`
 * with the tile that references the tileset (or `null` for the root tileset), the `tileset`, the `error`,
 * and the schema `url`, and the metadata functions throw for the tiles of that tileset.
 *
 * @example
 * const metadata = new TilesetMetadataPlugin();
 * tiles.registerPlugin( metadata );
 *
 * tiles.addEventListener( 'load-model', ( { tile } ) => {
 *
 *     const tileMetadata = metadata.getTileMetadata( tile );
 *
 * } );
 */
export class TilesetMetadataPlugin {

	constructor() {

		this.name = 'TILESET_METADATA_PLUGIN';
		this.tiles = null;

		// tileset -> { classes, error, promise }, held weakly so the info is released with the tileset
		this._schemas = new WeakMap();
		this._abortController = new AbortController();

	}

	init( tiles ) {

		this.tiles = tiles;

		// start loading the schemas of tilesets that loaded before the plugin was registered. Returning
		// true would end the traversal, so false is always returned to visit every loaded tile.
		tiles.traverse( tile => {

			const tileset = tile.internal?.tileset;
			if ( tileset ) {

				this._getSchemaInfo( tileset );

			}

			return false;

		}, null, false );

	}

	// called by the renderer before the tiles of a tileset are processed, so tiles are only added once
	// the schema has loaded
	preprocessTileset( tileset, url, parent ) {

		return this._initSchema( tileset, url, parent ).promise;

	}

	/**
	 * Returns the tileset metadata of the tileset that the given tile belongs to, or `null` if there is none.
	 * @param {Tile|null} [tile=null] - Defaults to the root tile of the root tileset.
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 * @throws If the metadata schema of the tileset has not loaded or failed to load.
	 */
	getTilesetMetadata( tile = null, target = {} ) {

		const tileset = getTileset( tile || this.tiles.root );
		return this._readEntities( tileset, [ tileset?.metadata ], target );

	}

	/**
	 * Returns the metadata of the given tile, or `null` if there is none.
	 * @param {Tile} tile
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 * @throws If the metadata schema of the tileset has not loaded or failed to load.
	 */
	getTileMetadata( tile, target = {} ) {

		return this._readEntities( getTileset( tile ), [ tile.metadata ], target );

	}

	/**
	 * Returns the metadata of the tile's content merged on top of the metadata of the group the content
	 * belongs to, or `null` if there is neither.
	 * @warn Group values are shadowed by content values for properties with the same name.
	 * @param {Tile} tile
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 * @throws If the metadata schema of the tileset has not loaded or failed to load.
	 */
	getContentMetadata( tile, target = {} ) {

		const tileset = getTileset( tile );
		const content = tile.content;
		const groups = tileset?.groups;
		const group = groups && content?.group !== undefined ? groups[ content.group ] : null;
		return this._readEntities( tileset, [ group, content?.metadata ], target );

	}

	/**
	 * Returns the metadata statistics of the tileset that the given tile belongs to, or `null` if there are none.
	 * @param {Tile|null} [tile=null] - Defaults to the root tile of the root tileset.
	 * @returns {Object|null}
	 */
	getStatistics( tile = null ) {

		return getTileset( tile || this.tiles.root )?.statistics || null;

	}

	dispose() {

		this._abortController.abort();

	}

	// returns the schema info of the given tileset, initializing it if the tileset was processed before the
	// plugin was registered
	_getSchemaInfo( tileset ) {

		const info = this._schemas.get( tileset );
		if ( info ) {

			return info;

		}

		// the schema uri is relative to the tileset, which is in the root tile's base path
		const { root } = tileset;
		const basePath = root.internal.basePath;
		const baseUrl = basePath.endsWith( '/' ) ? basePath : basePath + '/';
		return this._initSchema( tileset, baseUrl, root.parent );

	}

	_initSchema( tileset, baseUrl, parent ) {

		const info = {
			classes: null,
			error: null,
			promise: null,
		};
		this._schemas.set( tileset, info );

		if ( ! tileset.schemaUri ) {

			info.classes = parseSchema( tileset.schema || {} );
			return info;

		}

		// the schema uri is relative to the tileset
		const { tiles } = this;
		const base = new URL( baseUrl, globalThis.location?.href ).toString();
		let url = new URL( tileset.schemaUri, base ).toString();
		tiles.invokeAllPlugins( plugin => url = plugin.preprocessURL ? plugin.preprocessURL( url, null ) : url );

		info.promise = this
			._loadSchema( url )
			.then( schema => {

				info.classes = parseSchema( schema );

			} )
			.catch( error => {

				info.error = error;

				// the plugin has been disposed
				if ( error.name === 'AbortError' ) {

					return;

				}

				console.error( 'TilesetMetadataPlugin: Failed to load the metadata schema.', error );
				tiles.dispatchEvent( {
					type: 'load-error',
					tile: parent,
					tileset,
					error,
					url,
				} );

			} );

		return info;

	}

	async _loadSchema( url ) {

		const { tiles } = this;
		const signal = this._abortController.signal;
		const res = await tiles.invokeOnePlugin( plugin => plugin.fetchData && plugin.fetchData( url, { ...tiles.fetchOptions, signal } ) );
		if ( ! ( res instanceof Response ) ) {

			return res;

		} else if ( ! res.ok ) {

			throw new Error( `TilesetMetadataPlugin: Failed to load "${ url }" with status ${ res.status } : ${ res.statusText }` );

		}

		return res.json();

	}

	// reads the given metadata entities into the target, returning null if none have a known class.
	// Properties of later entities take precedence over properties of earlier ones with the same name.
	_readEntities( tileset, entities, target ) {

		// tiles without metadata entities have no metadata whether or not the schema has loaded
		if ( ! tileset || ! entities.some( Boolean ) ) {

			return null;

		}

		const { classes, error } = this._getSchemaInfo( tileset );
		if ( error ) {

			throw new Error( 'TilesetMetadataPlugin: The metadata schema of the tileset failed to load.', { cause: error } );

		} else if ( ! classes ) {

			throw new Error( 'TilesetMetadataPlugin: The metadata schema of the tileset has not loaded yet.' );

		}

		const properties = {};
		const values = {};
		let found = false;
		for ( const entity of entities ) {

			const classProperties = classes[ entity?.class ];
			if ( ! classProperties ) {

				continue;

			}

			found = true;

			const entityValues = entity.properties || {};
			for ( const name in classProperties ) {

				properties[ name ] = classProperties[ name ];
				values[ name ] = entityValues[ name ];

			}

		}

		if ( ! found ) {

			return null;

		}

		initializeFromClass( properties, target );

		for ( const name in properties ) {

			target[ name ] = readValue( properties[ name ], values[ name ], target[ name ] );

		}

		return target;

	}

}

// returns the tileset that contains the given tile, which the renderer keeps on the tileset's root tile
function getTileset( tile ) {

	while ( tile ) {

		const tileset = tile.internal?.tileset;
		if ( tileset ) {

			return tileset;

		}

		tile = tile.parent;

	}

	return null;

}

// returns the class properties of each class in the schema
function parseSchema( schema ) {

	const enums = schema.enums || {};
	const classes = {};
	for ( const className in schema.classes || {} ) {

		const properties = schema.classes[ className ].properties || {};
		const classProperties = {};
		for ( const name in properties ) {

			// metadata entities in JSON only store values so there are no accessor properties
			// overriding "offset" and "scale"
			classProperties[ name ] = new ClassProperty( enums, properties[ name ], null );

		}

		classes[ className ] = classProperties;

	}

	return classes;

}

// reads the JSON value of a single element into the target, converting vectors and matrices
function readElement( property, value, target ) {

	if ( isVectorType( property.type ) || isMatrixType( property.type ) ) {

		// matrices are stored in column-major order like three.js matrices
		return target.fromArray( value );

	}

	// scalars, booleans, strings, and enum names are stored directly
	return value;

}

// resolves the JSON value of a property, which may be missing, to its final value
function readValue( property, value, target ) {

	// a missing value is equivalent to a "noData" value in JSON metadata
	if ( value === undefined || value === null ) {

		return property.resolveDefault( target );

	}

	if ( property.array ) {

		target = property.shapeToProperty( target, value.length );
		for ( let i = 0, l = value.length; i < l; i ++ ) {

			target[ i ] = readElement( property, value[ i ], target[ i ] );

		}

	} else {

		target = readElement( property, value, property.shapeToProperty( target ) );

	}

	if ( property.isNoData( target ) ) {

		return property.resolveDefault( target );

	}

	return property.adjustValueScaleOffset( target );

}
