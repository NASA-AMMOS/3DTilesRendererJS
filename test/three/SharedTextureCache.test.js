import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SharedTextureCache } from '../../src/three/renderer/utils/SharedTextureCache.js';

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

// stands in for the platform image loader, counting the images loaded
function createImageLoader() {

	return {
		loads: 0,
		loadAsync() {

			this.loads ++;
			return Promise.resolve( new ImageBitmap() );

		},
	};

}

// parses the tile glTF from the given folder and returns its texture
async function loadTileTexture( cache, refs, folder, imageLoader ) {

	const loader = new GLTFLoader();
	loader.register( parser => {

		parser.textureLoader = imageLoader;
		return { name: 'test_image_loader' };

	} );
	loader.register( cache.createGLTFPlugin( refs ) );

	const { parser } = await loader.parseAsync( TILE_GLTF, `https://example.com/tiles/${ folder }/` );
	return parser.getDependency( 'texture', 0 );

}

function waitForDisposal() {

	return new Promise( resolve => setTimeout( resolve ) );

}

describe( 'SharedTextureCache', () => {

	it( 'shares one image between tiles that reference the same url from different folders', async () => {

		const cache = new SharedTextureCache();
		const imageLoader = createImageLoader();
		const textureA = await loadTileTexture( cache, cache.createTileRefs(), 'a', imageLoader );
		const textureB = await loadTileTexture( cache, cache.createTileRefs(), 'b', imageLoader );

		expect( imageLoader.loads ).toBe( 1 );
		expect( textureA ).not.toBe( textureB );
		expect( textureA.source ).toBe( textureB.source );
		expect( cache.isShared( textureA ) ).toBe( true );

	} );

	it( 'closes the image once the last tile using it is released', async () => {

		const cache = new SharedTextureCache();
		const imageLoader = createImageLoader();
		const refsA = cache.createTileRefs();
		const refsB = cache.createTileRefs();
		const texture = await loadTileTexture( cache, refsA, 'a', imageLoader );
		await loadTileTexture( cache, refsB, 'b', imageLoader );

		cache.releaseTileRefs( refsA );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( false );

		cache.releaseTileRefs( refsB );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );
		expect( cache.count ).toBe( 0 );

	} );

	it( 'does not load images for a tile released while it is loading', async () => {

		const cache = new SharedTextureCache();
		const imageLoader = createImageLoader();
		const refs = cache.createTileRefs();
		cache.releaseTileRefs( refs );

		await loadTileTexture( cache, refs, 'a', imageLoader );

		expect( imageLoader.loads ).toBe( 0 );
		expect( cache.count ).toBe( 0 );

	} );

} );
