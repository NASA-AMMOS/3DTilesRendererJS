import { Matrix2, Vector2, Vector3 } from 'three';
import * as Cesium from 'cesium';
import { TilesRenderer } from '../../src/three/renderer/tiles/TilesRenderer.js';
import { TilesetMetadataPlugin } from '../../src/three/plugins/TilesetMetadataPlugin.js';

const BASE_URL = 'https://tiles.example.com/data/';
const BOX = [ 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1 ];

// a class exercising every value transformation, with values for the tileset metadata
const FULL_SCHEMA = {
	id: 'full',
	enums: {
		kind: { valueType: 'UINT8', values: [ { name: 'Unknown', value: 0 }, { name: 'Rock', value: 1 }, { name: 'Ice', value: 2 } ] },
	},
	classes: {
		full: {
			properties: {
				scaled: { type: 'SCALAR', componentType: 'FLOAT32', offset: 10, scale: 2 },
				noDataDefault: { type: 'SCALAR', componentType: 'FLOAT64', noData: - 9999, default: 42.5 },
				intNoData: { type: 'SCALAR', componentType: 'INT16', noData: - 1, default: 7 },
				normalized: { type: 'SCALAR', componentType: 'UINT8', normalized: true },
				normalizedScaled: { type: 'SCALAR', componentType: 'UINT16', normalized: true, offset: - 1, scale: 100 },
				normalizedNegative: { type: 'SCALAR', componentType: 'INT8', normalized: true },
				vectorScaled: { type: 'VEC3', componentType: 'FLOAT32', offset: [ 1, 2, 3 ], scale: [ 10, 100, 1000 ] },
				vectorNoData: { type: 'VEC2', componentType: 'FLOAT64', noData: [ 0, 0 ], default: [ 5, 6 ] },
				matrixNormalized: { type: 'MAT2', componentType: 'UINT8', normalized: true },
				arrayScaled: { type: 'SCALAR', componentType: 'FLOAT32', array: true, count: 3, offset: [ 1, 2, 3 ], scale: [ 2, 2, 2 ] },
				arrayVariable: { type: 'SCALAR', componentType: 'UINT32', array: true },
				arrayVectors: { type: 'VEC2', componentType: 'FLOAT32', array: true, count: 2, offset: [[ 1, 1 ], [ 2, 2 ]] },
				arrayNoData: { type: 'SCALAR', componentType: 'INT32', array: true, count: 2, noData: [ - 1, - 1 ], default: [ 3, 4 ] },
				kind: { type: 'ENUM', enumType: 'kind', noData: 'Unknown', default: 'Rock' },
				kinds: { type: 'ENUM', enumType: 'kind', array: true },
				name: { type: 'STRING', noData: '', default: 'unnamed' },
				flag: { type: 'BOOLEAN' },
			},
		},
	},
};

const FULL_VALUES = {
	scaled: 1.5,
	noDataDefault: - 9999,
	intNoData: - 1,
	normalized: 255,
	normalizedScaled: 32768,
	normalizedNegative: - 128,
	vectorScaled: [ 1, 2, 3 ],
	vectorNoData: [ 0, 0 ],
	matrixNormalized: [ 0, 51, 102, 255 ],
	arrayScaled: [ 1, 2, 3 ],
	arrayVariable: [ 1, 2, 3, 4, 5 ],
	arrayVectors: [[ 1, 2 ], [ 3, 4 ]],
	arrayNoData: [ - 1, - 1 ],
	kind: 'Unknown',
	kinds: [ 'Ice', 'Rock' ],
	name: '',
	flag: true,
};

// tileset, tile, content, and group metadata like the "MetadataGranularities" sample
const GRANULARITIES_TILESET = {
	asset: { version: '1.1' },
	schema: {
		id: 'granularities',
		classes: {
			tileset: { properties: { author: { type: 'STRING' } } },
			tile: { properties: { population: { type: 'SCALAR', componentType: 'UINT32' } } },
			content: { properties: { vertices: { type: 'SCALAR', componentType: 'UINT32' } } },
			group: { properties: { color: { type: 'VEC3', componentType: 'UINT8' } } },
		},
	},
	statistics: { classes: { tile: { count: 2 } } },
	groups: [
		{ class: 'group', properties: { color: [ 64, 64, 255 ] } },
		{ class: 'group', properties: { color: [ 64, 255, 64 ] } },
	],
	metadata: { class: 'tileset', properties: { author: 'Someone' } },
	geometricError: 10,
	root: {
		boundingVolume: { box: BOX },
		geometricError: 5,
		metadata: { class: 'tile', properties: { population: 10 } },
		children: [
			{
				boundingVolume: { box: BOX },
				geometricError: 0,
				metadata: { class: 'tile', properties: { population: 18 } },
				content: { uri: 'a.glb', group: 1, metadata: { class: 'content', properties: { vertices: 1032 } } },
			},
			{
				boundingVolume: { box: BOX },
				geometricError: 0,
				contents: [
					{ uri: 'b.glb', group: 0, metadata: { class: 'content', properties: { vertices: 675 } } },
					{ uri: 'c.glb', group: 1, metadata: { class: 'content', properties: { vertices: 2048 } } },
				],
			},
		],
	},
};

function createTileset( schema, metadata, root = { boundingVolume: { box: BOX }, geometricError: 0 } ) {

	return {
		asset: { version: '1.1' },
		...schema,
		metadata,
		geometricError: 10,
		root,
	};

}

// refines every tile without a camera so contents such as external tilesets load
class RefineAllPlugin {

	calculateTileViewError( tile, target ) {

		target.inView = true;
		target.error = Infinity;
		target.distance = 0;
		return true;

	}

}

// loads the "tileset.json" file from the given in-memory files, updating until "isLoaded" returns true
async function loadTileset( files, plugins, isLoaded = tiles => Boolean( tiles.root ) ) {

	vi.stubGlobal( 'window', { location: { href: BASE_URL } } );
	vi.stubGlobal( 'fetch', async url => {

		const name = url.replace( BASE_URL, '' );
		return name in files ? new Response( JSON.stringify( files[ name ] ) ) : new Response( null, { status: 404 } );

	} );

	const tiles = new TilesRenderer( BASE_URL + 'tileset.json' );
	plugins.forEach( plugin => tiles.registerPlugin( plugin ) );

	const deadline = performance.now() + 5000;
	while ( ! isLoaded( tiles ) && performance.now() < deadline ) {

		tiles.update();
		await new Promise( resolve => setTimeout( resolve, 10 ) );

	}

	return tiles;

}

// preprocesses every child tile the way traversal eventually would
function preprocessAll( tiles, tile = tiles.root ) {

	tiles.ensureChildrenArePreprocessed( tile, true );
	tile.children.forEach( child => preprocessAll( tiles, child ) );

}

// flattens three.js and CesiumJS values into numbers for comparison
function flatten( value ) {

	if ( Array.isArray( value ) ) return value.map( flatten );
	if ( value?.isVector2 || value?.isVector3 || value?.isVector4 ) return value.toArray();
	if ( value?.isMatrix2 || value?.isMatrix3 || value?.isMatrix4 ) return Array.from( value.elements );
	if ( value instanceof Cesium.Cartesian2 ) return Cesium.Cartesian2.pack( value, [] );
	if ( value instanceof Cesium.Cartesian3 ) return Cesium.Cartesian3.pack( value, [] );
	if ( value instanceof Cesium.Cartesian4 ) return Cesium.Cartesian4.pack( value, [] );
	if ( value instanceof Cesium.Matrix2 ) return Cesium.Matrix2.toArray( value );
	if ( value instanceof Cesium.Matrix3 ) return Cesium.Matrix3.toArray( value );
	if ( value instanceof Cesium.Matrix4 ) return Cesium.Matrix4.toArray( value );
	return value;

}

describe( 'TilesetMetadataPlugin', () => {

	let warn;
	beforeEach( () => {

		warn = vi.spyOn( console, 'warn' ).mockImplementation( () => {} );

	} );

	afterEach( () => {

		vi.unstubAllGlobals();
		vi.restoreAllMocks();

	} );

	it( 'should resolve tileset, tile, content, and group metadata.', async () => {

		const metadata = new TilesetMetadataPlugin();
		const tiles = await loadTileset( { 'tileset.json': GRANULARITIES_TILESET }, [ metadata ] );
		preprocessAll( tiles );

		const [ single, multiple ] = tiles.root.children;
		expect( metadata.getTilesetMetadata() ).toEqual( { author: 'Someone' } );
		expect( metadata.getTileMetadata( tiles.root ) ).toEqual( { population: 10 } );
		expect( metadata.getTileMetadata( single ) ).toEqual( { population: 18 } );
		expect( metadata.getTileMetadata( multiple ) ).toBe( null );

		// content metadata is merged on top of the group metadata
		expect( metadata.getContentMetadata( single ) ).toEqual( { color: new Vector3( 64, 255, 64 ), vertices: 1032 } );
		expect( metadata.getContentMetadata( tiles.root ) ).toBe( null );

		// multiple contents are not supported yet
		expect( metadata.getContentMetadata( multiple ) ).toBe( null );

		expect( metadata.getStatistics() ).toEqual( { classes: { tile: { count: 2 } } } );

	} );

	it( 'should read properties named "__proto__" and ignore inherited class and property names.', async () => {

		const metadata = new TilesetMetadataPlugin();
		const tileset = JSON.parse( `{
			"asset": { "version": "1.1" },
			"schema": { "classes": {
				"__proto__": { "properties": {
					"__proto__": { "type": "SCALAR", "componentType": "UINT8" },
					"toString": { "type": "STRING" },
					"value": { "type": "STRING" }
				} }
			} },
			"metadata": { "class": "__proto__", "properties": { "__proto__": 7, "value": "ok" } },
			"geometricError": 10,
			"root": {
				"boundingVolume": { "box": ${ JSON.stringify( BOX ) } },
				"geometricError": 5,
				"metadata": { "class": "toString", "properties": {} }
			}
		}` );
		const tiles = await loadTileset( { 'tileset.json': tileset }, [ metadata ] );

		const result = metadata.getTilesetMetadata();
		expect( Object.getPrototypeOf( result ) ).toBe( null );
		expect( Object.hasOwn( result, '__proto__' ) ).toBe( true );
		expect( result[ '__proto__' ] ).toBe( 7 );
		expect( result.toString ).toBe( '' );
		expect( result.value ).toBe( 'ok' );

		// an entity whose class is an inherited Object.prototype property has no known class
		expect( metadata.getTileMetadata( tiles.root ) ).toBe( null );

	} );

	it( 'should throw when no tile is given before the root tileset has loaded.', () => {

		const metadata = new TilesetMetadataPlugin();
		const tiles = new TilesRenderer( BASE_URL + 'tileset.json' );
		tiles.registerPlugin( metadata );

		expect( () => metadata.getTilesetMetadata() ).toThrow( 'The tileset has not loaded yet' );
		expect( () => metadata.getStatistics() ).toThrow( 'The tileset has not loaded yet' );

	} );

	it( 'should shadow group values with content values of the same name.', async () => {

		const schema = {
			classes: {
				group: { properties: { name: { type: 'STRING' }, layer: { type: 'SCALAR', componentType: 'UINT8' } } },
				content: { properties: { name: { type: 'STRING' }, vertices: { type: 'SCALAR', componentType: 'UINT32' } } },
			},
		};
		const groups = [ { class: 'group', properties: { name: 'group', layer: 2 } } ];
		const root = {
			boundingVolume: { box: BOX },
			geometricError: 5,
			children: [
				{
					boundingVolume: { box: BOX },
					geometricError: 0,
					content: { uri: 'a.glb', group: 0, metadata: { class: 'content', properties: { name: 'content', vertices: 12 } } },
				},
				{
					boundingVolume: { box: BOX },
					geometricError: 0,
					content: { uri: 'b.glb', group: 0 },
				},
			],
		};

		const metadata = new TilesetMetadataPlugin();
		const tiles = await loadTileset( { 'tileset.json': createTileset( { schema, groups }, undefined, root ) }, [ metadata ] );
		preprocessAll( tiles );

		const [ withMetadata, groupOnly ] = tiles.root.children;
		expect( metadata.getContentMetadata( withMetadata ) ).toEqual( { name: 'content', layer: 2, vertices: 12 } );

		// content with a group and no metadata of its own
		expect( metadata.getContentMetadata( groupOnly ) ).toEqual( { name: 'group', layer: 2 } );

	} );

	it( 'should resolve values the same as CesiumJS.', async () => {

		const metadata = new TilesetMetadataPlugin();
		const entity = { class: 'full', properties: FULL_VALUES };
		await loadTileset( { 'tileset.json': createTileset( { schema: FULL_SCHEMA }, entity ) }, [ metadata ] );

		const result = metadata.getTilesetMetadata();
		const cesiumClass = Cesium.MetadataSchema.fromJson( FULL_SCHEMA ).classes.full;
		for ( const name in FULL_SCHEMA.classes.full.properties ) {

			const expected = Cesium.MetadataEntity.getProperty( name, entity.properties, cesiumClass );
			// keyed by name so a failure names the property
			expect( { [ name ]: flatten( result[ name ] ) } ).toEqual( { [ name ]: flatten( expected ) } );

		}

		// spot check the transformations directly
		expect( result.scaled ).toBe( 13 );
		expect( result.noDataDefault ).toBe( 42.5 );
		expect( result.vectorNoData ).toEqual( new Vector2( 5, 6 ) );
		expect( result.matrixNormalized ).toEqual( new Matrix2().set( 0, 0.4, 0.2, 1 ) );
		expect( result.arrayVectors ).toEqual( [ new Vector2( 2, 3 ), new Vector2( 5, 6 ) ] );
		expect( result.kind ).toBe( 'Rock' );
		expect( result.kinds ).toEqual( [ 'Ice', 'Rock' ] );

	} );

	it( 'should resolve missing values to the default value or the type default.', async () => {

		const metadata = new TilesetMetadataPlugin();
		const entity = { class: 'full', properties: { flag: true } };
		await loadTileset( { 'tileset.json': createTileset( { schema: FULL_SCHEMA }, entity ) }, [ metadata ] );

		const result = metadata.getTilesetMetadata();
		expect( result.noDataDefault ).toBe( 42.5 );
		expect( result.vectorNoData ).toEqual( new Vector2( 5, 6 ) );
		expect( result.arrayNoData ).toEqual( [ 3, 4 ] );
		expect( result.kind ).toBe( 'Rock' );
		expect( result.name ).toBe( 'unnamed' );

		// no "default" so the type's zero value is used, like the glTF metadata accessors
		expect( result.scaled ).toBe( 0 );
		expect( result.vectorScaled ).toEqual( new Vector3() );
		expect( result.matrixNormalized ).toEqual( new Matrix2() );
		expect( result.arrayVariable ).toEqual( [] );

	} );

	it( 'should fill the provided target and reuse its vectors.', async () => {

		const metadata = new TilesetMetadataPlugin();
		const entity = { class: 'full', properties: FULL_VALUES };
		await loadTileset( { 'tileset.json': createTileset( { schema: FULL_SCHEMA }, entity ) }, [ metadata ] );

		const vector = new Vector3();
		const target = { vectorScaled: vector, unrelated: 1 };
		expect( metadata.getTilesetMetadata( null, target ) ).toBe( target );
		expect( target.vectorScaled ).toBe( vector );
		expect( vector ).toEqual( new Vector3( 11, 202, 3003 ) );
		expect( 'unrelated' in target ).toBe( false );

	} );

	it( 'should load a schema from "schemaUri" before the root tile is added.', async () => {

		const metadata = new TilesetMetadataPlugin();
		const tileset = createTileset( { schemaUri: 'schemas/full.json' }, { class: 'full', properties: { flag: true } } );
		await loadTileset( { 'tileset.json': tileset, 'schemas/full.json': FULL_SCHEMA }, [ metadata ] );

		// readable as soon as the root tile is available
		expect( metadata.getTilesetMetadata().flag ).toBe( true );
		expect( metadata.getTilesetMetadata().name ).toBe( 'unnamed' );

	} );

	it( 'should load the schema of an external tileset before its tiles are added.', async () => {

		const external = createTileset(
			{ schemaUri: 'schemas/full.json' },
			undefined,
			{ boundingVolume: { box: BOX }, geometricError: 0, metadata: { class: 'full', properties: { scaled: 1.5 } } },
		);
		const root = createTileset( {}, undefined, { boundingVolume: { box: BOX }, geometricError: 5, content: { uri: 'external/tileset.json' } } );

		const metadata = new TilesetMetadataPlugin();
		const tiles = await loadTileset(
			{ 'tileset.json': root, 'external/tileset.json': external, 'external/schemas/full.json': FULL_SCHEMA },
			[ new RefineAllPlugin(), metadata ],
			tiles => tiles.root?.children.length > 0,
		);

		// the schema uri is relative to the external tileset
		expect( metadata.getTileMetadata( tiles.root.children[ 0 ] ).scaled ).toBe( 13 );

	} );

	it( 'should read tilesets that loaded before the plugin was registered.', async () => {

		const external = createTileset(
			{ schema: { classes: { building: { properties: { floors: { type: 'SCALAR', componentType: 'UINT8' } } } } } },
			undefined,
			{ boundingVolume: { box: BOX }, geometricError: 0, metadata: { class: 'building', properties: { floors: 4 } } },
		);
		const root = createTileset(
			GRANULARITIES_TILESET,
			GRANULARITIES_TILESET.metadata,
			{ boundingVolume: { box: BOX }, geometricError: 5, content: { uri: 'external.json' } },
		);

		const tiles = await loadTileset(
			{ 'tileset.json': root, 'external.json': external },
			[ new RefineAllPlugin() ],
			tiles => tiles.root?.children.length > 0,
		);

		const metadata = new TilesetMetadataPlugin();
		tiles.registerPlugin( metadata );
		expect( metadata.getTilesetMetadata() ).toEqual( { author: 'Someone' } );
		expect( metadata.getTileMetadata( tiles.root.children[ 0 ] ) ).toEqual( { floors: 4 } );

	} );

	it( 'should throw until the schema loads when the plugin is registered after the tileset loaded.', async () => {

		const tileset = createTileset( { schemaUri: 'schema.json' }, { class: 'full', properties: { flag: true } } );
		const tiles = await loadTileset( { 'tileset.json': tileset, 'schema.json': FULL_SCHEMA }, [] );

		const metadata = new TilesetMetadataPlugin();
		tiles.registerPlugin( metadata );
		expect( () => metadata.getTilesetMetadata() ).toThrow( 'has not loaded yet' );

		// tiles without metadata have none whether or not the schema has loaded
		expect( metadata.getTileMetadata( tiles.root ) ).toBe( null );

		await vi.waitFor( () => expect( metadata.getTilesetMetadata()?.flag ).toBe( true ) );

	} );

	it( 'should dispatch a "load-error" event and throw when the schema fails to load.', async () => {

		const consoleError = vi.spyOn( console, 'error' ).mockImplementation( () => {} );
		const events = [];
		const listener = { init: tiles => tiles.addEventListener( 'load-error', e => events.push( e ) ) };

		const metadata = new TilesetMetadataPlugin();
		const tileset = createTileset( { schemaUri: 'missing.json' }, { class: 'full', properties: { flag: true } } );
		const tiles = await loadTileset( { 'tileset.json': tileset }, [ listener, metadata ] );

		// the tiles still load without the metadata
		expect( tiles.root ).not.toBe( null );
		expect( events ).toHaveLength( 1 );
		expect( events[ 0 ].tile ).toBe( null );
		expect( events[ 0 ].tileset ).toBe( tiles.rootTileset );
		expect( events[ 0 ].url ).toBe( BASE_URL + 'missing.json' );
		expect( events[ 0 ].error.message ).toContain( '404' );
		expect( consoleError ).toHaveBeenCalled();

		expect( () => metadata.getTilesetMetadata() ).toThrow( 'failed to load' );
		expect( metadata.getStatistics() ).toBe( null );

	} );

	it( 'should resolve the metadata of external tilesets against their own schema.', async () => {

		const external = createTileset(
			{ schema: { id: 'external', classes: { building: { properties: { floors: { type: 'SCALAR', componentType: 'UINT8' } } } } } },
			{ class: 'building', properties: { floors: 3 } },
			{ boundingVolume: { box: BOX }, geometricError: 0, metadata: { class: 'building', properties: { floors: 4 } } },
		);
		const root = createTileset(
			GRANULARITIES_TILESET,
			GRANULARITIES_TILESET.metadata,
			{ boundingVolume: { box: BOX }, geometricError: 5, content: { uri: 'external.json' } },
		);

		const metadata = new TilesetMetadataPlugin();
		const tiles = await loadTileset(
			{ 'tileset.json': root, 'external.json': external },
			[ new RefineAllPlugin(), metadata ],
			tiles => tiles.root?.children.length > 0,
		);

		const externalRoot = tiles.root.children[ 0 ];
		expect( metadata.getTileMetadata( externalRoot ) ).toEqual( { floors: 4 } );
		expect( metadata.getTilesetMetadata( externalRoot ) ).toEqual( { floors: 3 } );
		expect( metadata.getTilesetMetadata() ).toEqual( { author: 'Someone' } );

	} );

	it( 'should only warn about tileset metadata when the plugin is not registered.', async () => {

		const tiles = await loadTileset( { 'tileset.json': GRANULARITIES_TILESET }, [] );
		preprocessAll( tiles );

		// a single warning for the tileset, which covers its tile metadata
		const messages = warn.mock.calls.map( args => args[ 0 ] );
		expect( messages.filter( m => /TilesetMetadataPlugin/.test( m ) ) ).toEqual( [
			'TilesRenderer: Tileset metadata requires the TilesetMetadataPlugin.',
		] );

		warn.mockClear();
		const withPlugin = await loadTileset( { 'tileset.json': GRANULARITIES_TILESET }, [ new TilesetMetadataPlugin() ] );
		preprocessAll( withPlugin );

		const remaining = warn.mock.calls.map( args => args[ 0 ] );
		expect( remaining ).toEqual( [ 'TilesRenderer: Multiple tile contents are not supported.' ] );

	} );

} );
