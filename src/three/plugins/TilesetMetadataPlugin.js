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

		// tileset root tile -> { tileset, classes }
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
		return this._readEntities( info, [ info?.tileset.metadata ], target );

	}

	/**
	 * Returns the metadata of the given tile, or `null` if there is none.
	 * @param {Tile} tile
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 */
	getTileMetadata( tile, target = {} ) {

		return this._readEntities( this._getTilesetInfo( tile ), [ tile.metadata ], target );

	}

	/**
	 * Returns the metadata of the tile's content merged on top of the metadata of the group the content
	 * belongs to, or `null` if there is neither.
	 * @warn Group values are shadowed by content values for properties with the same name.
	 * @param {Tile} tile
	 * @param {Object} [target={}] - Object to store the property values in.
	 * @returns {Object|null}
	 */
	getContentMetadata( tile, target = {} ) {

		const info = this._getTilesetInfo( tile );
		const content = tile.content;
		const groups = info?.tileset.groups;
		const group = groups && content?.group !== undefined ? groups[ content.group ] : null;
		return this._readEntities( info, [ group, content?.metadata ], target );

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

	// reads the given metadata entities into the target, returning null if none have a known class.
	// Properties of later entities take precedence over properties of earlier ones with the same name.
	_readEntities( info, entities, target ) {

		const properties = {};
		const values = {};
		let found = false;
		for ( const entity of entities ) {

			const classProperties = info?.classes?.[ entity?.class ];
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
