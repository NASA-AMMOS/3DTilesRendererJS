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

// loads the tile glTF from the given folder the way a tile load does, returning its texture and locked urls
async function loadTile( cache, manager, folder ) {

	cache.beginLoad();

	const { parser } = await new GLTFLoader( manager ).parseAsync( TILE_GLTF, `https://example.com/tiles/${ folder }/` );
	const texture = await parser.getDependency( 'texture', 0 );
	const urls = cache.lockTextures( [ texture ] );

	cache.endLoad();
	return { texture, urls };

}

function waitForDisposal() {

	return new Promise( resolve => setTimeout( resolve ) );

}

describe( 'SharedTextureCache', () => {

	it( 'shares one image between tiles that reference the same url from different folders', async () => {

		const { cache, manager, getLoads } = createCache();
		const tileA = await loadTile( cache, manager, 'a' );
		const tileB = await loadTile( cache, manager, 'b' );

		expect( getLoads() ).toBe( 1 );
		expect( tileA.texture ).not.toBe( tileB.texture );
		expect( tileA.texture.source ).toBe( tileB.texture.source );
		expect( cache.isShared( tileA.texture ) ).toBe( true );

	} );

	it( 'closes the image once the last tile using it is released', async () => {

		const { cache, manager } = createCache();
		const tileA = await loadTile( cache, manager, 'a' );
		const tileB = await loadTile( cache, manager, 'b' );

		tileA.urls.forEach( url => cache.release( url ) );
		await waitForDisposal();
		expect( tileA.texture.image.closed ).toBe( false );

		tileB.urls.forEach( url => cache.release( url ) );
		await waitForDisposal();
		expect( tileA.texture.image.closed ).toBe( true );
		expect( cache.count ).toBe( 0 );

	} );

	it( 'releases images loaded for a tile that never locks them once no loads are running', async () => {

		const { cache, manager } = createCache();
		cache.beginLoad();
		const { parser } = await new GLTFLoader( manager ).parseAsync( TILE_GLTF, 'https://example.com/tiles/a/' );
		const texture = await parser.getDependency( 'texture', 0 );
		cache.endLoad();

		await waitForDisposal();
		expect( texture.image.closed ).toBe( true );
		expect( cache.count ).toBe( 0 );

	} );

} );
