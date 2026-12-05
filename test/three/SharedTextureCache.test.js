import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SharedTextureCache, SHARED_IMAGE_REGEX } from '../../src/three/renderer/utils/SharedTextureCache.js';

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
			return Promise.resolve( { width: 1, height: 1 } );

		},
	};

	return { cache, manager, getLoads: () => loads };

}

// loads the tile glTF from the given folder the way a tile load does, returning its texture
async function loadTexture( manager, folder ) {

	const { parser } = await new GLTFLoader( manager ).parseAsync( TILE_GLTF, `https://example.com/tiles/${ folder }/` );
	return parser.getDependency( 'texture', 0 );

}

describe( 'SharedTextureCache', () => {

	it( 'shares one image between tiles that reference the same url from different folders', async () => {

		const { manager, getLoads } = createCache();
		const textureA = await loadTexture( manager, 'a' );
		const textureB = await loadTexture( manager, 'b' );

		expect( getLoads() ).toBe( 1 );
		expect( textureA ).not.toBe( textureB );
		expect( textureA.source ).toBe( textureB.source );

	} );

	it( 'reports the image as unused once the last counted texture using it is released', async () => {

		const { cache, manager, getLoads } = createCache();
		const textureA = await loadTexture( manager, 'a' );
		const textureB = await loadTexture( manager, 'b' );
		cache.lockTextures( [ textureA ] );
		cache.lockTextures( [ textureB ] );

		expect( cache.releaseTexture( textureA ) ).toBe( false );
		expect( cache.releaseTexture( textureB ) ).toBe( true );

		// the image is loaded again once it is no longer used
		await loadTexture( manager, 'a' );
		expect( getLoads() ).toBe( 2 );

	} );

	it( 'counts clones of the returned texture', async () => {

		const { cache, manager } = createCache();
		const texture = await loadTexture( manager, 'a' );
		const clone = texture.clone();
		cache.lockTextures( [ texture, clone ] );

		expect( cache.releaseTexture( clone ) ).toBe( false );
		expect( cache.releaseTexture( texture ) ).toBe( true );

	} );

	it( 'reports textures not loaded through the cache as unused', () => {

		const { cache } = createCache();
		expect( cache.releaseTexture( new Texture() ) ).toBe( true );

	} );

} );
