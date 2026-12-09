import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Matrix, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { TilesRenderer } from '../../src/babylonjs/renderer/tiles/TilesRenderer.js';
import { LRUCache } from '../../src/core/renderer/utilities/LRUCache.js';

vi.mock( '../../src/babylonjs/renderer/loaders/GLTFLoader.js', () => ( {
	GLTFLoader: class {

		constructor( scene ) {

			this.scene = scene;
			this.adjustmentTransform = Matrix.Identity();

		}

		async parse() {

			const node = new TransformNode( 'tile', this.scene );
			node.rotationQuaternion = Quaternion.Identity();
			return { scene: node, container: { dispose: vi.fn() } };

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

describe( 'Babylon.js TilesRenderer memory', () => {

	let tiles;
	beforeEach( () => {

		const scene = new Scene( new NullEngine() );
		tiles = new TilesRenderer( null, scene );
		tiles.lruCache = new LRUCache();

	} );

	it( 'should track the tile container and dispose it with the tile.', async () => {

		const tile = createTile( tiles );
		await tiles.parseTile( createGlbBuffer(), tile, 'glb', 'http://localhost/tile.glb', new AbortController().signal );

		const { container } = tile.engineData;
		expect( tiles.resourceTracker.getBytes( tile, 'container' ) ).toBe( 1 );

		tiles.disposeTile( tile );
		expect( container.dispose ).toHaveBeenCalledOnce();
		expect( tile.engineData.container ).toBe( null );
		expect( tiles.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should dispose the content of an aborted parse without tracking it.', async () => {

		const tile = createTile( tiles );
		const controller = new AbortController();
		controller.abort();

		await tiles.parseTile( createGlbBuffer(), tile, 'glb', 'http://localhost/tile.glb', controller.signal );

		expect( tile.engineData.container ).toBe( null );
		expect( tiles.resourceTracker.getBytes( tile ) ).toBe( 0 );

	} );

} );
