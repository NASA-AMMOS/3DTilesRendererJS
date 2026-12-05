import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SharedTextureCache, SharedImageLoader, SHARED_IMAGE_REGEX } from '../../src/three/renderer/utils/SharedTextureCache.js';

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

// creates a loading manager with a shared image loader registered the way each tiles renderer does, with an image
// loader that counts the images loaded
function createManager( cache ) {

	const manager = new LoadingManager();
	const loader = new SharedImageLoader( manager, cache );
	manager.addHandler( SHARED_IMAGE_REGEX, loader );

	let loads = 0;
	loader.imageLoader = {
		setRequestHeader() {},
		setCrossOrigin() {},
		loadAsync() {

			loads ++;
			return Promise.resolve( new ImageBitmap() );

		},
	};

	return { manager, getLoads: () => loads };

}

function createCache() {

	const cache = new SharedTextureCache();
	return { cache, ...createManager( cache ) };

}

// loads the tile glTF from the given folder the way a tile parse does, returning its texture
async function loadTexture( cache, manager, folder ) {

	cache.beginParse();

	try {

		const { parser } = await new GLTFLoader( manager ).parseAsync( TILE_GLTF, `https://example.com/tiles/${ folder }/` );
		const texture = await parser.getDependency( 'texture', 0 );
		cache.lockTextures( [ texture ] );
		return texture;

	} finally {

		cache.endParse();

	}

}

function waitForDisposal() {

	return new Promise( resolve => setTimeout( resolve ) );

}

describe( 'SharedTextureCache', () => {

	it( 'shares one image between tiles that reference the same url from different folders', async () => {

		const { cache, manager, getLoads } = createCache();
		const textureA = await loadTexture( cache, manager, 'a' );
		const textureB = await loadTexture( cache, manager, 'b' );

		expect( getLoads() ).toBe( 1 );
		expect( textureA ).not.toBe( textureB );
		expect( textureA.source ).toBe( textureB.source );

	} );

	it( 'shares one image between renderers that use the same cache', async () => {

		const { cache, manager, getLoads } = createCache();
		const other = createManager( cache );
		const textureA = await loadTexture( cache, manager, 'a' );
		const textureB = await loadTexture( cache, other.manager, 'b' );

		expect( getLoads() + other.getLoads() ).toBe( 1 );
		expect( textureA.source ).toBe( textureB.source );

	} );

	it( 'closes the image once the last counted texture using it is released', async () => {

		const { cache, manager, getLoads } = createCache();
		const textureA = await loadTexture( cache, manager, 'a' );
		const textureB = await loadTexture( cache, manager, 'b' );

		expect( cache.releaseTexture( textureA ) ).toBe( false );
		await waitForDisposal();
		expect( textureA.image.closed ).toBe( false );

		expect( cache.releaseTexture( textureB ) ).toBe( false );
		await waitForDisposal();
		expect( textureA.image.closed ).toBe( true );

		// the image is loaded again once it has been closed
		await loadTexture( cache, manager, 'a' );
		expect( getLoads() ).toBe( 2 );

	} );

	it( 'counts clones of the returned texture', async () => {

		const { cache, manager } = createCache();
		const texture = await loadTexture( cache, manager, 'a' );
		const clone = texture.clone();
		cache.lockTextures( [ clone ] );

		cache.releaseTexture( texture );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( false );

		cache.releaseTexture( clone );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'keeps an unused image while a tile is parsing since it may hold an uncounted clone', async () => {

		const { cache, manager } = createCache();
		const texture = await loadTexture( cache, manager, 'a' );

		cache.beginParse();
		cache.releaseTexture( texture );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( false );

		cache.endParse();
		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'closes images that are never counted once no tiles are parsing', async () => {

		const { cache, manager } = createCache();

		cache.beginParse();
		const { parser } = await new GLTFLoader( manager ).parseAsync( TILE_GLTF, 'https://example.com/tiles/a/' );
		const texture = await parser.getDependency( 'texture', 0 );
		cache.endParse();

		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );
		expect( cache.cache.size ).toBe( 0 );

	} );

	it( 'leaves textures not loaded through the cache to the caller', () => {

		const { cache } = createCache();
		expect( cache.releaseTexture( new Texture() ) ).toBe( true );

	} );

} );
