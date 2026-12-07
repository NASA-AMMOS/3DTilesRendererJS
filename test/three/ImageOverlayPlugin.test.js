import { BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Texture } from 'three';
import { ImageOverlayPlugin } from '../../src/plugins.js';
import { WGS84_ELLIPSOID } from '../../src/three/renderer/math/GeoConstants.js';
import { ResourceTracker } from '../../src/core/renderer/utilities/ResourceTracker.js';
import { getTextureByteLength } from '../../src/three/renderer/utils/MemoryUtils.js';

// Builds the minimal structures needed to exercise the tile splitting logic
// without a renderer: a plugin with one stub overlay that always wants to
// split, and a loaded tile scene containing a single 100 x 100 m quad.
function createSplitFixture() {

	const plugin = new ImageOverlayPlugin( { resolution: 256 } );
	plugin.tiles = {
		surface: WGS84_ELLIPSOID,
		processNodeQueue: { remove() {} },
		lruCache: { remove() {} },
	};

	const tile = {
		refine: 'REPLACE',
		geometricError: 0.3,
		boundingVolume: { box: [ 0, 0, 0, 50, 0, 0, 0, 50, 0, 0, 0, 1 ] },
		children: [],
		content: { uri: './tile.glb' },
		internal: { virtualChildCount: 0 },
		engineData: { transformInverse: new Matrix4() },
	};

	const overlay = { frame: null, shouldSplit: () => true };
	plugin.overlayInfo.set( overlay, {
		tileInfo: new Map( [[ tile, { target: {}, range: [ 0, 0, 1, 1 ] } ]] ),
	} );

	const scene = new Group();
	const mesh = new Mesh( new PlaneGeometry( 100, 100 ), new MeshBasicMaterial() );
	mesh.position.set( WGS84_ELLIPSOID.radius.x, 0, 0 );
	scene.add( mesh );
	scene.updateMatrixWorld( true );

	return { plugin, tile, scene };

}

describe( 'ImageOverlayPlugin tile splitting', () => {

	it( 'raises the tile geometric error to the overlay texel size while splits exist', async () => {

		const { plugin, tile, scene } = createSplitFixture();
		await plugin.expandVirtualChildren( scene, tile );

		// one texel of the 256 px overlay texture spans contentSize / resolution,
		// here the diagonal of a 100 x 100 quad divided by 256
		const texelError = Math.sqrt( 2 * 100 * 100 ) / 256;
		expect( tile.children.length ).toBeGreaterThan( 0 );
		expect( tile.internal.virtualChildCount ).toBe( tile.children.length );
		expect( tile.geometricError ).toBeCloseTo( texelError, 10 );

		// split children inherit half the raised error, keeping the ladder halving
		tile.children.forEach( child => {

			expect( child.geometricError ).toBeCloseTo( texelError / 2, 10 );

		} );

	} );

	it( 'does not raise the error of tiles that produce no splits', async () => {

		const { plugin, tile, scene } = createSplitFixture();
		for ( const info of plugin.overlayInfo.values() ) {

			info.tileInfo.get( tile ).target = null;

		}

		await plugin.expandVirtualChildren( scene, tile );

		expect( tile.children.length ).toBe( 0 );
		expect( tile.geometricError ).toBe( 0.3 );

	} );

	it( 'splits additive tiles without raising their geometric error', async () => {

		const { plugin, tile, scene } = createSplitFixture();
		tile.refine = 'ADD';
		await plugin.expandVirtualChildren( scene, tile );

		expect( tile.children.length ).toBeGreaterThan( 0 );
		expect( tile.geometricError ).toBe( 0.3 );

		plugin._removeVirtualChildren( tile );

		expect( tile.refine ).toBe( 'ADD' );
		expect( tile.geometricError ).toBe( 0.3 );

	} );

	it( 'restores the original geometric error when splits are removed', async () => {

		const { plugin, tile, scene } = createSplitFixture();
		await plugin.expandVirtualChildren( scene, tile );
		expect( tile.geometricError ).not.toBe( 0.3 );

		plugin._removeVirtualChildren( tile );

		expect( tile.children.length ).toBe( 0 );
		expect( tile.internal.virtualChildCount ).toBe( 0 );
		expect( tile.refine ).toBe( 'REPLACE' );
		expect( tile.geometricError ).toBe( 0.3 );

	} );

} );

// Initializes a plugin against a stub tiles renderer, capturing the event handlers it registers
function createLoadingFixture() {

	const handlers = {};
	const resourceTracker = new ResourceTracker();
	const plugin = new ImageOverlayPlugin( { resolution: 256 } );
	plugin.init( {
		visibleTiles: new Set(),
		resourceTracker,
		forEachLoadedModel() {},
		addEventListener( type, callback ) {

			handlers[ type ] = callback;

		},
		dispatchEvent() {},
	} );

	return { plugin, handlers, resourceTracker };

}

// An overlay that never finishes loading, counting calls to "setRegionVisible"
function createPendingOverlay() {

	return {
		isReady: false,
		frame: null,
		alphaInvert: false,
		alphaMask: false,
		regionVisibleCalls: 0,
		init: () => new Promise( () => {} ),
		whenReady: () => new Promise( () => {} ),
		setResolution() {},
		setRegionVisible() {

			this.regionVisibleCalls ++;

		},
	};

}

describe( 'ImageOverlayPlugin overlays added while tiles load', () => {

	it( 'adds overlays to tiles that are still downloading', () => {

		const { plugin, handlers } = createLoadingFixture();
		const tile = {};
		const overlay = createPendingOverlay();

		handlers[ 'tile-download-start' ]( { tile, url: './tile.glb' } );
		plugin.addOverlay( overlay );

		expect( plugin.overlayInfo.get( overlay ).tileInfo.has( tile ) ).toBe( true );

	} );

	it( 'fills a layer slot for every overlay before all of them have loaded for the tile', () => {

		const { plugin } = createLoadingFixture();
		const tile = {};
		const loaded = createPendingOverlay();
		const loading = createPendingOverlay();
		plugin.addOverlay( loaded );
		plugin.addOverlay( loading );

		// process the tile, which waits on the overlays to load
		const scene = new Group();
		const mesh = new Mesh( new PlaneGeometry(), new MeshBasicMaterial() );
		scene.add( mesh );
		plugin._processTileModel( scene, tile );

		// finish loading only the first overlay for the tile
		const texture = new Texture();
		const attribute = new BufferAttribute( new Float32Array( 12 ), 3 );
		const info = plugin.overlayInfo.get( loaded ).tileInfo.get( tile );
		info.target = texture;
		info.meshInfo.set( mesh, { attribute } );
		plugin._updateLayers( tile );

		const { layerMaps, layerInfo } = plugin.meshParams.get( mesh );
		expect( mesh.material.defines.LAYER_COUNT ).toBe( 2 );
		expect( layerMaps.value ).toEqual( [ texture, null ] );
		expect( layerInfo.value ).toEqual( [ loaded, loading ] );
		expect( mesh.geometry.getAttribute( 'layer_uv_0' ) ).toBe( attribute );

	} );

	it( 'skips region visibility for tiles whose overlay range is not computed yet', () => {

		const { plugin, handlers } = createLoadingFixture();
		const tile = {};
		const overlay = createPendingOverlay();

		plugin.addOverlay( overlay );
		handlers[ 'tile-download-start' ]( { tile, url: './tile.glb' } );
		handlers[ 'tile-visibility-change' ]( { tile, visible: true } );

		expect( overlay.regionVisibleCalls ).toBe( 0 );

	} );

} );

describe( 'ImageOverlayPlugin memory', () => {

	// Adds an overlay that returns the given texture to a processed tile, returning the tile's overlay info
	function addOverlayToTile( plugin, overlay, tile ) {

		plugin.addOverlay( overlay );
		plugin.processedTiles.add( tile );
		plugin.tileScenes.set( tile, new Group() );
		plugin.tileControllers.set( tile, new AbortController() );

		const info = { range: [ 0, 0, 1, 1 ], target: null, meshInfo: new Map(), failed: false };
		plugin.overlayInfo.get( overlay ).tileInfo.set( tile, info );
		return info;

	}

	it( 'counts a fetched overlay texture against the tile and releases it when the overlay is removed', async () => {

		const { plugin, resourceTracker } = createLoadingFixture();
		const tile = {};
		const texture = new Texture( { width: 4, height: 4 } );
		const overlay = {
			...createPendingOverlay(),
			releaseCalls: 0,
			getTexture: async () => texture,
			releaseTexture() {

				this.releaseCalls ++;

			},
		};

		const info = addOverlayToTile( plugin, overlay, tile );
		await plugin._fetchTileOverlayTexture( tile, overlay, info );

		const bytes = Math.round( getTextureByteLength( texture ) );
		expect( bytes ).toBeGreaterThan( 0 );
		expect( resourceTracker.getBytes( tile, 'ImageOverlayPlugin' ) ).toBe( bytes );

		// the overlay still releases its own texture
		plugin.deleteOverlay( overlay );
		expect( resourceTracker.getBytes( tile ) ).toBe( 0 );
		expect( overlay.releaseCalls ).toBe( 1 );

	} );

	it( 'does not count the overlay texture if the tile is disposed while it loads', async () => {

		const { plugin, resourceTracker } = createLoadingFixture();
		const tile = {};
		const overlay = {
			...createPendingOverlay(),
			getTexture: async () => {

				plugin.tileControllers.get( tile ).abort();
				return new Texture( { width: 4, height: 4 } );

			},
		};

		const info = addOverlayToTile( plugin, overlay, tile );
		await plugin._fetchTileOverlayTexture( tile, overlay, info );

		expect( resourceTracker.getBytes( tile ) ).toBe( 0 );

	} );

} );
