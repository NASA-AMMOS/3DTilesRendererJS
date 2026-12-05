import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SharedTextureCache } from '../../src/three/renderer/utils/SharedTextureCache.js';
import { TileLoadingManager } from '../../src/three/renderer/utils/TileLoadingManager.js';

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

// creates a cache with an image loader that counts the images loaded
function createCache() {

	const manager = new LoadingManager();
	const cache = new SharedTextureCache( manager );

	let loads = 0;
	cache.loader = {
		loadAsync() {

			loads ++;
			return Promise.resolve( new ImageBitmap() );

		},
	};

	return { cache, manager, getLoads: () => loads };

}

// parses the tile glTF from the given folder with a tile manager, returning its texture and the tile manager,
// which holds the images requested until it is disposed
async function parseTile( cache, manager, folder ) {

	const tileManager = new TileLoadingManager( manager, cache );
	const { parser } = await new GLTFLoader( tileManager ).parseAsync( TILE_GLTF, `https://example.com/tiles/${ folder }/` );
	const texture = await parser.getDependency( 'texture', 0 );
	return { texture, tileManager };

}

// parses a tile the way the tiles renderer does, locking its texture before the parse finishes
async function loadTile( cache, manager, folder ) {

	const { texture, tileManager } = await parseTile( cache, manager, folder );
	cache.lockTextures( [ texture ] );
	tileManager.dispose();
	return texture;

}

describe( 'SharedTextureCache', () => {

	it( 'shares one image between tiles that reference the same url from different folders', async () => {

		const { cache, manager, getLoads } = createCache();
		const textureA = await loadTile( cache, manager, 'a' );
		const textureB = await loadTile( cache, manager, 'b' );

		expect( getLoads() ).toBe( 1 );
		expect( textureA ).not.toBe( textureB );
		expect( textureA.source ).toBe( textureB.source );

	} );

	it( 'closes the image once the last texture using it is released', async () => {

		const { cache, manager, getLoads } = createCache();
		const textureA = await loadTile( cache, manager, 'a' );
		const textureB = await loadTile( cache, manager, 'b' );

		expect( cache.releaseTexture( textureA ) ).toBe( false );
		await Promise.resolve();
		expect( textureA.image.closed ).toBe( false );

		expect( cache.releaseTexture( textureB ) ).toBe( false );
		await Promise.resolve();
		expect( textureA.image.closed ).toBe( true );

		// the image is loaded again once it has been closed
		await loadTile( cache, manager, 'a' );
		expect( getLoads() ).toBe( 2 );

	} );

	it( 'keeps the image while a tile using it is still parsing', async () => {

		const { cache, manager } = createCache();
		const textureA = await loadTile( cache, manager, 'a' );
		const parsing = await parseTile( cache, manager, 'b' );

		cache.releaseTexture( textureA );
		await Promise.resolve();
		expect( textureA.image.closed ).toBe( false );

		parsing.tileManager.dispose();
		await Promise.resolve();
		expect( textureA.image.closed ).toBe( true );

	} );

	it( 'counts clones of the returned texture', async () => {

		const { cache, manager } = createCache();
		const texture = await loadTile( cache, manager, 'a' );
		const clone = texture.clone();
		cache.lockTextures( [ clone ] );

		cache.releaseTexture( texture );
		await Promise.resolve();
		expect( texture.image.closed ).toBe( false );

		cache.releaseTexture( clone );
		await Promise.resolve();
		expect( texture.image.closed ).toBe( true );

	} );

	it( 'uses handlers registered on the renderer manager over the cache', async () => {

		const { cache, manager, getLoads } = createCache();
		const userLoader = { load: ( url, onLoad ) => onLoad( new Texture() ) };
		manager.addHandler( /\.png$/, userLoader );

		const tileManager = new TileLoadingManager( manager, cache );
		expect( tileManager.getHandler( 'https://example.com/textures/brick.png' ) ).toBe( userLoader );
		expect( getLoads() ).toBe( 0 );

	} );

	it( 'leaves textures not loaded through the cache to the caller', () => {

		const { cache } = createCache();
		expect( cache.releaseTexture( new Texture() ) ).toBe( true );

	} );

} );
