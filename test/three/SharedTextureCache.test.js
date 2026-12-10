import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SharedTextureCache, SharedImageLoader, SHARED_IMAGE_REGEX } from '../../src/three/renderer/utils/SharedTextureCache.js';

// node does not provide image bitmaps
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

// creates a manager with the shared image loader registered like a tiles renderer, counting the images loaded
function createManager( cache ) {

	const manager = new LoadingManager();
	const loader = new SharedImageLoader( manager, cache );
	manager.addHandler( SHARED_IMAGE_REGEX, loader );

	manager.loads = 0;
	loader.imageLoader = {
		setRequestHeader() {},
		setCrossOrigin() {},
		loadAsync() {

			manager.loads ++;
			return Promise.resolve( new ImageBitmap() );

		},
	};

	return manager;

}

// parses the tile glTF from the given folder like a tile parse, optionally locking its texture
async function loadTexture( cache, manager, folder, lock = true ) {

	cache.beginParse();

	const { parser } = await new GLTFLoader( manager ).parseAsync( TILE_GLTF, `https://example.com/tiles/${ folder }/` );
	const texture = await parser.getDependency( 'texture', 0 );
	if ( lock ) {

		cache.lockTexture( texture );

	}

	cache.endParse();
	return texture;

}

function waitForDisposal() {

	return new Promise( resolve => setTimeout( resolve ) );

}

describe( 'SharedTextureCache', () => {

	let cache, manager;
	beforeEach( () => {

		cache = new SharedTextureCache();
		manager = createManager( cache );

	} );

	it( 'shares one image between tiles that reference it from different folders', async () => {

		const textureA = await loadTexture( cache, manager, 'a' );
		const textureB = await loadTexture( cache, manager, 'b' );

		expect( manager.loads ).toBe( 1 );
		expect( textureA ).not.toBe( textureB );
		expect( textureA.source ).toBe( textureB.source );

	} );

	it( 'shares one image between renderers', async () => {

		const otherManager = createManager( cache );
		const textureA = await loadTexture( cache, manager, 'a' );
		const textureB = await loadTexture( cache, otherManager, 'b' );

		expect( manager.loads + otherManager.loads ).toBe( 1 );
		expect( textureA.source ).toBe( textureB.source );

	} );

	it( 'closes the image once every texture using it is released', async () => {

		const textureA = await loadTexture( cache, manager, 'a' );
		const textureB = textureA.clone();
		cache.lockTexture( textureB );

		cache.releaseTexture( textureA );
		await waitForDisposal();
		expect( textureA.image.closed ).toBe( false );

		cache.releaseTexture( textureB );
		await waitForDisposal();
		expect( textureA.image.closed ).toBe( true );

	} );

	it( 'needs one release for a texture locked more than once', async () => {

		const texture = await loadTexture( cache, manager, 'a' );
		cache.lockTexture( texture );

		cache.releaseTexture( texture );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'keeps unused images while a tile is parsing', async () => {

		const texture = await loadTexture( cache, manager, 'a' );

		cache.beginParse();
		cache.releaseTexture( texture );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( false );

		cache.endParse();
		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'closes images that are never locked once no tiles are parsing', async () => {

		const texture = await loadTexture( cache, manager, 'a', false );

		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'leaves textures not loaded through the cache to the caller', () => {

		expect( cache.releaseTexture( new Texture() ) ).toBe( true );

	} );

} );
