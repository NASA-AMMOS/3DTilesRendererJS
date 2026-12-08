import { BoxGeometry, DataTexture, Mesh, MeshBasicMaterial, Texture } from 'three';
import { estimateBytesUsed } from 'three/addons/utils/BufferGeometryUtils.js';
import { TilesRenderer } from '../../src/three/renderer/tiles/TilesRenderer.js';
import { BatchedTilesPlugin } from '../../src/three/plugins/batched/BatchedTilesPlugin.js';
import { LRUCache } from '../../src/core/renderer/utilities/LRUCache.js';
import { getTextureByteLength } from '../../src/three/renderer/utils/MemoryUtils.js';

const URL = 'http://localhost/tile.pnts';

// stands in for the browser ImageBitmap class, which isn't available in node
class TestImageBitmap {

	constructor() {

		this.width = 2;
		this.height = 2;
		this.closed = false;

	}

	close() {

		this.closed = true;

	}

}

// Builds a pnts tile with two points
function createPntsBuffer() {

	const positions = new Float32Array( [ 0, 0, 0, 1, 1, 1 ] );
	let json = JSON.stringify( { POINTS_LENGTH: 2, POSITION: { byteOffset: 0 } } );
	while ( json.length % 8 !== 0 ) {

		json += ' ';

	}

	const headerBytes = new TextEncoder().encode( json );
	const byteLength = 28 + headerBytes.byteLength + positions.byteLength;
	const buffer = new ArrayBuffer( byteLength );
	const dataView = new DataView( buffer );
	const bytes = new Uint8Array( buffer );

	bytes.set( new TextEncoder().encode( 'pnts' ), 0 );
	dataView.setUint32( 4, 1, true );
	dataView.setUint32( 8, byteLength, true );
	dataView.setUint32( 12, headerBytes.byteLength, true );
	dataView.setUint32( 16, positions.byteLength, true );
	bytes.set( headerBytes, 28 );
	bytes.set( new Uint8Array( positions.buffer ), 28 + headerBytes.byteLength );

	return buffer;

}

function createTile( tiles ) {

	const tile = {
		boundingVolume: { box: [ 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1 ] },
		geometricError: 1,
		refine: 'REPLACE',
		content: { uri: 'tile.pnts' },
		children: [],
	};

	tiles.preprocessNode( tile, 'http://localhost' );
	return tile;

}

function parseTile( tiles, tile, signal = new AbortController().signal ) {

	return tiles.parseTile( createPntsBuffer(), tile, 'pnts', URL, signal );

}

// Creates a mesh with a data texture, an image bitmap texture, and mesh features
function createContent() {

	const geometry = new BoxGeometry();
	const dataTexture = new DataTexture( new Uint8Array( 16 ), 2, 2 );
	const bitmap = new TestImageBitmap();
	const bitmapTexture = new Texture( bitmap );
	const material = new MeshBasicMaterial( { map: dataTexture, alphaMap: bitmapTexture } );
	const mesh = new Mesh( geometry, material );

	// the mesh features texture array has empty slots for unused textures
	const featureTexture = new DataTexture( new Uint8Array( 4 ), 1, 1 );
	mesh.userData.meshFeatures = { textures: [ null, featureTexture ] };

	return { mesh, geometry, material, dataTexture, bitmapTexture, bitmap, featureTexture };

}

// Returns the unique geometries in the tile scene
function getGeometries( tile ) {

	const geometries = new Set();
	tile.engineData.scene.traverse( c => {

		if ( c.geometry ) {

			geometries.add( c.geometry );

		}

	} );

	return [ ...geometries ];

}

describe( 'TilesRenderer memory', () => {

	let tiles;
	beforeEach( () => {

		globalThis.ImageBitmap = TestImageBitmap;
		tiles = new TilesRenderer();
		tiles.lruCache = new LRUCache();

	} );

	afterEach( () => {

		delete globalThis.ImageBitmap;

	} );

	it( 'should track the tile content with labels and byte sizes.', async () => {

		const content = createContent();
		tiles.registerPlugin( { processTileModel: scene => scene.add( content.mesh ) } );

		const tile = createTile( tiles );
		await parseTile( tiles, tile );

		const { resourceTracker } = tiles;
		const geometryBytes = getGeometries( tile ).reduce( ( sum, g ) => sum + Math.round( estimateBytesUsed( g ) ), 0 );
		const textureBytes = [ content.dataTexture, content.bitmapTexture, content.featureTexture ]
			.reduce( ( sum, t ) => sum + Math.round( getTextureByteLength( t ) ), 0 );

		expect( geometryBytes ).toBeGreaterThan( 0 );
		expect( textureBytes ).toBeGreaterThan( 0 );
		expect( resourceTracker.getBytes( tile, 'geometry' ) ).toBe( geometryBytes );
		expect( resourceTracker.getBytes( tile, 'texture' ) ).toBe( textureBytes );
		expect( resourceTracker.getBytes( tile ) ).toBe( geometryBytes + textureBytes );
		expect( tiles.lruCache.cachedBytes ).toBe( geometryBytes + textureBytes );

	} );

	it( 'should dispose the tile content and close image bitmaps when the tile is disposed.', async () => {

		const content = createContent();
		tiles.registerPlugin( { processTileModel: scene => scene.add( content.mesh ) } );

		const tile = createTile( tiles );
		await parseTile( tiles, tile );

		const disposed = [ ...getGeometries( tile ), content.material, content.dataTexture, content.bitmapTexture, content.featureTexture ];
		const spies = disposed.map( item => vi.spyOn( item, 'dispose' ) );

		tiles.disposeTile( tile );

		spies.forEach( spy => expect( spy ).toHaveBeenCalledOnce() );
		expect( content.bitmap.closed ).toBe( true );
		expect( tile.engineData.scene ).toBe( null );
		expect( tiles.resourceTracker.getBytes( tile ) ).toBe( 0 );
		expect( tiles.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should dispose the content of an aborted parse without releasing the tile memory.', async () => {

		const content = createContent();
		tiles.registerPlugin( { processTileModel: scene => scene.add( content.mesh ) } );

		// memory from a newer request for the same tile
		const tile = createTile( tiles );
		const newer = { disposed: 0 };
		tiles.resourceTracker.track( tile, newer, { bytes: 5, dispose: r => r.disposed ++ } );

		const controller = new AbortController();
		controller.abort();

		const dispose = vi.spyOn( content.dataTexture, 'dispose' );
		await parseTile( tiles, tile, controller.signal );

		expect( dispose ).toHaveBeenCalledOnce();
		expect( content.bitmap.closed ).toBe( true );
		expect( newer.disposed ).toBe( 0 );
		expect( tiles.resourceTracker.getBytes( tile ) ).toBe( 5 );
		expect( tile.engineData.scene ).toBeFalsy();

	} );

	it( 'should not dispose a texture shared between tiles until both tiles are disposed.', async () => {

		const shared = new DataTexture( new Uint8Array( 16 ), 2, 2 );
		tiles.registerPlugin( {
			processTileModel: scene => scene.add( new Mesh( new BoxGeometry(), new MeshBasicMaterial( { map: shared } ) ) ),
		} );

		const tileA = createTile( tiles );
		const tileB = createTile( tiles );
		await parseTile( tiles, tileA );
		await parseTile( tiles, tileB );

		const dispose = vi.spyOn( shared, 'dispose' );
		const bytesBefore = tiles.lruCache.cachedBytes;

		tiles.disposeTile( tileA );
		expect( dispose ).not.toHaveBeenCalled();
		expect( tiles.resourceTracker.getBytes( tileB, 'texture' ) ).toBe( 16 );
		expect( tiles.lruCache.cachedBytes ).toBeLessThan( bytesBefore );

		tiles.disposeTile( tileB );
		expect( dispose ).toHaveBeenCalledOnce();
		expect( tiles.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should count an image shared between tiles once and close it once both tiles are disposed.', async () => {

		// request the image through the renderer's shared image handler, like a tile loader requesting an external image
		const imageUrl = 'http://localhost/textures/shared.png';
		tiles._sharedImageLoader.imageLoader = {
			setRequestHeader() {},
			setCrossOrigin() {},
			loadAsync: () => Promise.resolve( new TestImageBitmap() ),
		};

		tiles.registerPlugin( {
			processTileModel: scene => new Promise( resolve => {

				tiles.manager.getHandler( imageUrl ).load( imageUrl, texture => {

					scene.add( new Mesh( new BoxGeometry(), new MeshBasicMaterial( { map: texture } ) ) );
					resolve();

				} );

			} ),
		} );

		const tileA = createTile( tiles );
		const tileB = createTile( tiles );
		await parseTile( tiles, tileA );
		await parseTile( tiles, tileB );

		const getMap = tile => tile.engineData.scene.children.find( c => c.material ).material.map;
		const textureA = getMap( tileA );
		const textureB = getMap( tileB );
		expect( textureA ).not.toBe( textureB );
		expect( textureA.source ).toBe( textureB.source );
		expect( tiles.resourceTracker.getBytesByLabel().texture ).toBe( Math.round( getTextureByteLength( textureA ) ) );

		// the cache closes unused images asynchronously
		tiles.disposeTile( tileA );
		await new Promise( resolve => setTimeout( resolve ) );
		expect( textureA.image.closed ).toBe( false );

		tiles.disposeTile( tileB );
		await new Promise( resolve => setTimeout( resolve ) );
		expect( textureA.image.closed ).toBe( true );
		expect( tiles.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should load images with a registered handler before the shared texture cache.', () => {

		const { manager } = tiles;
		expect( manager.getHandler( 'brick.png' ) ).toBe( tiles._sharedImageLoader );
		expect( manager.getHandler( 'data:image/png;base64,AAAA' ) ).toBe( null );

		// handlers registered after the renderer is created take priority
		const handler = { load() {} };
		manager.addHandler( /\.png$/, handler );
		expect( manager.getHandler( 'brick.png' ) ).toBe( handler );
		expect( manager.getHandler( 'brick.jpg' ) ).toBe( tiles._sharedImageLoader );

	} );

	it( 'should warn and return the tracked bytes from the deprecated "calculateBytesUsed".', async () => {

		const warn = vi.spyOn( console, 'warn' ).mockImplementation( () => {} );
		const tile = createTile( tiles );
		await parseTile( tiles, tile );

		expect( tiles.calculateBytesUsed( tile ) ).toBe( tiles.resourceTracker.getBytes( tile ) );
		expect( warn ).toHaveBeenCalledOnce();
		warn.mockRestore();

	} );

} );

describe( 'BatchedTilesPlugin memory', () => {

	// a renderer stub with the functions the plugin calls when no textures are involved
	const renderer = {
		getContext: () => ( { getParameter: () => 2048, MAX_3D_TEXTURE_SIZE: 0 } ),
	};

	let tiles;
	beforeEach( () => {

		globalThis.ImageBitmap = TestImageBitmap;
		tiles = new TilesRenderer();
		tiles.lruCache = new LRUCache();

	} );

	afterEach( () => {

		delete globalThis.ImageBitmap;

	} );

	async function loadBatchedTile( discardOriginalContent ) {

		const plugin = new BatchedTilesPlugin( { renderer, discardOriginalContent } );
		const geometry = new BoxGeometry();
		tiles.registerPlugin( plugin );
		tiles.registerPlugin( { processTileModel: scene => scene.add( new Mesh( geometry, new MeshBasicMaterial() ) ) } );

		const tile = createTile( tiles );
		await parseTile( tiles, tile );

		return { plugin, tile, geometry };

	}

	it( 'should release the original content and track the batched copy in its place.', async () => {

		const { plugin, tile, geometry } = await loadBatchedTile( true );
		const bytes = tiles.resourceTracker.getBytes( tile );
		const dispose = vi.spyOn( geometry, 'dispose' );

		plugin.addSceneToBatchedMesh( tile.engineData.scene, tile );

		expect( dispose ).toHaveBeenCalledOnce();
		expect( tile.engineData.scene ).toBe( null );
		expect( tiles.resourceTracker.getBytes( tile ) ).toBe( bytes );
		expect( tiles.resourceTracker.getBytes( tile, 'BatchedTilesPlugin' ) ).toBe( bytes );
		expect( tiles.lruCache.cachedBytes ).toBe( bytes );

		// disposing the tile removes it from the batched mesh
		const deleteInstance = vi.spyOn( plugin.batchedMesh, 'deleteInstance' );
		tiles.disposeTile( tile );

		expect( deleteInstance ).toHaveBeenCalledOnce();
		expect( plugin.getTileBatchIds( tile ) ).toBeUndefined();
		expect( tiles.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should keep the original content tracked when not discarding it.', async () => {

		const { plugin, tile, geometry } = await loadBatchedTile( false );
		const bytes = tiles.resourceTracker.getBytes( tile );
		const dispose = vi.spyOn( geometry, 'dispose' );

		plugin.addSceneToBatchedMesh( tile.engineData.scene, tile );

		expect( dispose ).not.toHaveBeenCalled();
		expect( tile.engineData.scene ).not.toBe( null );
		expect( tiles.resourceTracker.getBytes( tile, 'BatchedTilesPlugin' ) ).toBe( 0 );
		expect( tiles.resourceTracker.getBytes( tile ) ).toBe( bytes );

		tiles.disposeTile( tile );
		expect( dispose ).toHaveBeenCalledOnce();
		expect( tiles.lruCache.cachedBytes ).toBe( 0 );

	} );

} );
