import { LoadingManager } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SharedTextureCache, SHARED_IMAGE_REGEX } from '../../src/three/renderer/utils/SharedTextureCache.js';

// the cache closes image bitmaps, which node does not provide
class ImageBitmapStub {

	constructor() {

		this.width = 1;
		this.height = 1;
		this.closed = false;

	}

	close() {

		this.closed = true;

	}

}

globalThis.ImageBitmap = globalThis.ImageBitmap || ImageBitmapStub;

// GLTFLoader reads "self.URL" when loading images
globalThis.self = globalThis.self || globalThis;

// a tile glTF referencing an image in a folder shared with other tiles
const TILE_GLTF = JSON.stringify( {
	asset: { version: '2.0' },
	images: [ { uri: '../textures/brick.png' } ],
	textures: [ { source: 0 } ],
} );

// creates a cache registered on a loading manager, with an image loader that counts the images loaded
function createCache() {

	const manager = new LoadingManager();
	const cache = new SharedTextureCache( manager );
	manager.addHandler( SHARED_IMAGE_REGEX, cache );

	let loads = 0;
	cache.loader = {
		loadAsync() {

			loads ++;
			return Promise.resolve( new ImageBitmap() );

		},
	};

	return { cache, manager, getLoads: () => loads };

}

// loads the tile glTF from the given folder the way a tile load does, returning its texture
async function loadTexture( manager, folder ) {

	const { parser } = await new GLTFLoader( manager ).parseAsync( TILE_GLTF, `https://example.com/tiles/${ folder }/` );
	return parser.getDependency( 'texture', 0 );

}

function waitForDisposal() {

	return new Promise( resolve => setTimeout( resolve ) );

}

describe( 'SharedTextureCache', () => {

	it( 'shares one image between tiles that reference the same url from different folders', async () => {

		const { cache, manager, getLoads } = createCache();
		const textureA = await loadTexture( manager, 'a' );
		const textureB = await loadTexture( manager, 'b' );

		expect( getLoads() ).toBe( 1 );
		expect( textureA ).not.toBe( textureB );
		expect( textureA.source ).toBe( textureB.source );
		expect( cache.isShared( textureA ) ).toBe( true );

	} );

	it( 'closes the image once the last texture using it is released', async () => {

		const { cache, manager } = createCache();
		const textureA = await loadTexture( manager, 'a' );
		const textureB = await loadTexture( manager, 'b' );

		cache.releaseTexture( textureA );
		await waitForDisposal();
		expect( textureA.image.closed ).toBe( false );

		cache.releaseTexture( textureB );
		await waitForDisposal();
		expect( textureA.image.closed ).toBe( true );
		expect( cache.count ).toBe( 0 );

	} );

	it( 'releases a texture only once when it is released more than once', async () => {

		const { cache, manager } = createCache();
		const textureA = await loadTexture( manager, 'a' );
		const textureB = await loadTexture( manager, 'b' );

		cache.releaseTexture( textureA );
		cache.releaseTexture( textureA );
		await waitForDisposal();
		expect( textureB.image.closed ).toBe( false );

	} );

} );
