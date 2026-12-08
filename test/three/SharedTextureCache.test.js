import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SharedTextureCache, GLTFSharedTexturesPlugin } from '../../src/three/renderer/utils/SharedTextureCache.js';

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
const createTileGltf = uri => JSON.stringify( {
	asset: { version: '2.0' },
	images: [ { uri } ],
	textures: [ { source: 0 } ],
} );

const SHARED_IMAGE_URI = '../textures/brick.png';

// creates a glTF loader with the shared textures plugin, replacing the image loader GLTFLoader selects with one
// that counts the images loaded
function createLoader( cache, manager = new LoadingManager() ) {

	const loader = new GLTFLoader( manager );
	loader.loads = 0;
	loader.register( parser => {

		parser.textureLoader = {
			load( url, onLoad ) {

				loader.loads ++;
				onLoad( new ImageBitmap() );

			},
			loadAsync() {

				loader.loads ++;
				return Promise.resolve( new ImageBitmap() );

			},
		};

		return { name: 'TEST_IMAGE_LOADER' };

	} );
	loader.register( parser => new GLTFSharedTexturesPlugin( parser, cache ) );

	return loader;

}

// parses the tile glTF from the given folder like a tile parse, optionally locking its texture
async function loadTexture( cache, loader, folder, lock = true, uri = SHARED_IMAGE_URI ) {

	cache.beginParse();

	const { parser } = await loader.parseAsync( createTileGltf( uri ), `https://example.com/tiles/${ folder }/` );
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

	let cache, loader;
	beforeEach( () => {

		cache = new SharedTextureCache();
		loader = createLoader( cache );

	} );

	it( 'shares one image between tiles that reference it from different folders', async () => {

		const textureA = await loadTexture( cache, loader, 'a' );
		const textureB = await loadTexture( cache, loader, 'b' );

		expect( loader.loads ).toBe( 1 );
		expect( textureA ).not.toBe( textureB );
		expect( textureA.source ).toBe( textureB.source );

	} );

	it( 'shares one image between renderers', async () => {

		const otherLoader = createLoader( cache );
		const textureA = await loadTexture( cache, loader, 'a' );
		const textureB = await loadTexture( cache, otherLoader, 'b' );

		expect( loader.loads + otherLoader.loads ).toBe( 1 );
		expect( textureA.source ).toBe( textureB.source );

	} );

	it( 'loads images with a registered handler instead of the cache', async () => {

		const manager = new LoadingManager();
		const handlerTexture = new Texture();
		manager.addHandler( /\.png$/, { load: ( url, onLoad ) => onLoad( handlerTexture ) } );

		const texture = await loadTexture( cache, createLoader( cache, manager ), 'a', false );
		expect( texture.source ).toBe( handlerTexture.source );
		expect( cache.cache.size ).toBe( 0 );

	} );

	it( 'leaves embedded images to the image loader GLTFLoader selected', async () => {

		const texture = await loadTexture( cache, loader, 'a', false, 'data:image/png;base64,AAAA' );
		expect( loader.loads ).toBe( 1 );
		expect( texture.image ).toBeInstanceOf( ImageBitmap );
		expect( cache.cache.size ).toBe( 0 );

	} );

	it( 'closes the image once every texture using it is released', async () => {

		const textureA = await loadTexture( cache, loader, 'a' );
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

		const texture = await loadTexture( cache, loader, 'a' );
		cache.lockTexture( texture );

		cache.releaseTexture( texture );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'keeps unused images while a tile is parsing', async () => {

		const texture = await loadTexture( cache, loader, 'a' );

		cache.beginParse();
		cache.releaseTexture( texture );
		await waitForDisposal();
		expect( texture.image.closed ).toBe( false );

		cache.endParse();
		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'closes images that are never locked once no tiles are parsing', async () => {

		const texture = await loadTexture( cache, loader, 'a', false );

		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'leaves textures not loaded through the cache to the caller', () => {

		expect( cache.releaseTexture( new Texture() ) ).toBe( true );

	} );

} );
