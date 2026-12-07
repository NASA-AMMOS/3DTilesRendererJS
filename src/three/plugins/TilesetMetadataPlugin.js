/** @import { Tile } from '3d-tiles-renderer/core' */
import { ClassProperty } from './gltf/metadata/classes/ClassProperty.js';
import {
	initializeFromClass,
	isMatrixType,
	isVectorType,
} from './gltf/metadata/utilities/ClassPropertyHelpers.js';

/**
 * Plugin that reads the 3D Tiles 1.1 metadata stored in tileset JSON: tileset, tile, content and
 * group metadata conforming to the tileset's metadata schema. Values are resolved against the
 * schema class definitions, applying "noData", "default", "normalized", "offset", and "scale".
 * Vectors and matrices are returned as three.js vectors and matrices, and enums as their names.
 * Missing values without a "default" resolve to the type's zero value, like the glTF metadata
 * accessors.
 *
 * Register the plugin before the tileset loads. When a tileset references its schema with
 * "schemaUri" the metadata functions return `null` until the schema has loaded.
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

		// tileset root tile -> { tileset, schema, classes }
		this._tilesets = new Map();
		this._onLoadTileset = ( { tileset, url } ) => this._registerTileset( tileset, url );

	}

	init( tiles ) {

		this.tiles = tiles;
		tiles.addEventListener( 'load-tileset', this._onLoadTileset );

		// handle a root tileset that loaded before the plugin was registered
		if ( tiles.rootTileset ) {

			this._registerTileset( tiles.rootTileset, tiles.rootURL );

		}

	}

	/**
	 * Returns the tileset metadata of the tileset that the given tile belongs to, or `null` if there is none.
	 * @param {Tile|null} [tile=null] - Defaults to the root tile of the root tileset.
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 */
	getTilesetMetadata( tile = null, target = {} ) {

		const info = this._getTilesetInfo( tile || this.tiles.root );
		return this._readEntity( info, info?.tileset.metadata, target );

	}

	/**
	 * Returns the metadata of the given tile, or `null` if there is none.
	 * @param {Tile} tile
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 */
	getTileMetadata( tile, target = {} ) {

		return this._readEntity( this._getTilesetInfo( tile ), tile.metadata, target );

	}

	/**
	 * Returns the metadata of the tile content at the given index, or `null` if there is none. The index
	 * selects an entry of `tile.contents` for tiles with multiple contents and is 0 for `tile.content`.
	 * @param {Tile} tile
	 * @param {number} [index=0]
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 */
	getContentMetadata( tile, index = 0, target = {} ) {

		const content = getContent( tile, index );
		return this._readEntity( this._getTilesetInfo( tile ), content?.metadata, target );

	}

	/**
	 * Returns the metadata of the group that the tile content at the given index belongs to, or `null` if
	 * there is none.
	 * @param {Tile} tile
	 * @param {number} [index=0]
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 */
	getGroupMetadata( tile, index = 0, target = {} ) {

		const info = this._getTilesetInfo( tile );
		const group = getContent( tile, index )?.group;
		const groups = info?.tileset.groups;
		return this._readEntity( info, groups && group !== undefined ? groups[ group ] : null, target );

	}

	/**
	 * Returns the metadata schema of the tileset that the given tile belongs to, or `null` if there is none
	 * or it has not loaded yet.
	 * @param {Tile|null} [tile=null] - Defaults to the root tile of the root tileset.
	 * @returns {Object|null}
	 */
	getSchema( tile = null ) {

		return this._getTilesetInfo( tile || this.tiles.root )?.schema || null;

	}

	/**
	 * Returns the metadata statistics of the tileset that the given tile belongs to, or `null` if there are none.
	 * @param {Tile|null} [tile=null] - Defaults to the root tile of the root tileset.
	 * @returns {Object|null}
	 */
	getStatistics( tile = null ) {

		return this._getTilesetInfo( tile || this.tiles.root )?.tileset.statistics || null;

	}

	dispose() {

		this.tiles.removeEventListener( 'load-tileset', this._onLoadTileset );
		this._tilesets.clear();

	}

	_registerTileset( tileset, url ) {

		const info = {
			tileset,
			schema: null,
			classes: null,
		};
		this._tilesets.set( tileset.root, info );

		if ( tileset.schema ) {

			setSchema( info, tileset.schema );

		} else if ( tileset.schemaUri ) {

			this._loadSchema( tileset.schemaUri, url )
				.then( schema => setSchema( info, schema ) )
				.catch( error => console.error( 'TilesetMetadataPlugin: Failed to load the metadata schema.', error ) );

		}

	}

	async _loadSchema( schemaUri, tilesetUrl ) {

		// the schema uri is relative to the tileset
		const { tiles } = this;
		const base = new URL( tilesetUrl, globalThis.location?.href ).toString();
		let url = new URL( schemaUri, base ).toString();
		tiles.invokeAllPlugins( plugin => url = plugin.preprocessURL ? plugin.preprocessURL( url, null ) : url );

		const res = await tiles.invokeOnePlugin( plugin => plugin.fetchData && plugin.fetchData( url, tiles.fetchOptions ) );
		if ( ! ( res instanceof Response ) ) {

			return res;

		} else if ( ! res.ok ) {

			throw new Error( `Failed to load "${ url }" with status ${ res.status } : ${ res.statusText }` );

		}

		return res.json();

	}

	// returns the info of the tileset that contains the given tile
	_getTilesetInfo( tile ) {

		const tilesets = this._tilesets;
		while ( tile ) {

			const info = tilesets.get( tile );
			if ( info ) {

				return info;

			}

			tile = tile.parent;

		}

		return null;

	}

	_readEntity( info, entity, target ) {

		const classProperties = info?.classes?.[ entity?.class ];
		if ( ! classProperties ) {

			return null;

		}

		initializeFromClass( classProperties, target );

		const values = entity.properties || {};
		for ( const name in classProperties ) {

			target[ name ] = readValue( classProperties[ name ], values[ name ], target[ name ] );

		}

		return target;

	}

}

// returns the content at the given index, supporting both "content" and "contents"
function getContent( tile, index ) {

	if ( tile.contents ) {

		return tile.contents[ index ] || null;

	}

	return index === 0 ? tile.content || null : null;

}

function setSchema( info, schema ) {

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

	info.schema = schema;
	info.classes = classes;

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
