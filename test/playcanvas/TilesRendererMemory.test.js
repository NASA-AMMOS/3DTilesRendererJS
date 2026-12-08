import { Entity } from 'playcanvas';
import { TilesRenderer } from '../../src/playcanvas/renderer/tiles/TilesRenderer.js';
import { LRUCache } from '../../src/core/renderer/utilities/LRUCache.js';
import { disposeModel } from '../../src/playcanvas/renderer/loaders/GLTFLoader.js';

// a container with 120 bytes of vertex and index buffers and a 50 byte texture
function createContainer() {

	return {
		resource: {
			renders: [ { resource: { meshes: [ { vertexBuffer: { numBytes: 100 }, indexBuffer: [ { numBytes: 20 } ] } ] } } ],
			textures: [ { resource: { gpuSize: 50 } } ],
		},
	};

}

vi.mock( '../../src/playcanvas/renderer/loaders/GLTFLoader.js', () => ( {
	disposeModel: vi.fn(),
	GLTFLoader: class {

		async parse() {

			return { scene: new Entity(), container: createContainer() };

		}

	},
} ) );

// a glb header so the content is parsed as glTF
function createGlbBuffer() {

	const buffer = new ArrayBuffer( 12 );
	new Uint8Array( buffer ).set( new TextEncoder().encode( 'glTF' ) );
	return buffer;

}

function createTile( tiles ) {

	const tile = {
		boundingVolume: { box: [ 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1 ] },
		geometricError: 1,
		refine: 'REPLACE',
		content: { uri: 'tile.glb' },
		children: [],
	};

	tiles.preprocessNode( tile, 'http://localhost' );
	return tile;

}

describe( 'PlayCanvas TilesRenderer memory', () => {

	let tiles, app;
	beforeEach( () => {

		disposeModel.mockClear();
		app = { assets: {} };
		tiles = new TilesRenderer( null, app );
		tiles.lruCache = new LRUCache();

	} );

	it( 'should track the tile container memory and dispose it with the tile.', async () => {

		const tile = createTile( tiles );
		await tiles.parseTile( createGlbBuffer(), tile, 'glb', 'http://localhost/tile.glb', new AbortController().signal );

		expect( tiles.resourceTracker.getBytes( tile, 'container' ) ).toBe( 170 );
		expect( tiles.lruCache.cachedBytes ).toBe( 170 );

		const { scene, container } = tile.engineData;
		tiles.disposeTile( tile );

		expect( disposeModel ).toHaveBeenCalledExactlyOnceWith( scene, container, app.assets );
		expect( tile.engineData.scene ).toBe( null );
		expect( tiles.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should dispose the content of an aborted parse without tracking it.', async () => {

		const tile = createTile( tiles );
		const controller = new AbortController();
		controller.abort();

		await tiles.parseTile( createGlbBuffer(), tile, 'glb', 'http://localhost/tile.glb', controller.signal );

		expect( disposeModel ).toHaveBeenCalledOnce();
		expect( tiles.resourceTracker.getBytes( tile ) ).toBe( 0 );

	} );

} );
