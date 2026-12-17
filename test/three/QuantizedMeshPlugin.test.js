import { TilesRenderer } from '../../src/three/renderer/tiles/TilesRenderer.js';
import { QuantizedMeshPlugin } from '../../src/three/plugins/QuantizedMeshPlugin.js';

describe( 'QuantizedMeshPlugin', () => {

	// loads the given layer.json and returns the tiles renderer and plugin
	async function loadLayer( layer ) {

		const tiles = new TilesRenderer( 'https://example.com/terrain/layer.json' );
		const plugin = new QuantizedMeshPlugin();
		tiles.registerPlugin( plugin );

		// answers the layer.json request
		tiles.registerPlugin( {
			fetchData: () => Promise.resolve( new Response( JSON.stringify( layer ) ) ),
		} );

		await plugin.loadRootTileset();
		return { tiles, plugin };

	}

	// loads the given layer.json and returns the Accept header used for the tile requests after it
	async function getAcceptHeaderForLayer( layer ) {

		const { tiles } = await loadLayer( layer );
		return tiles.fetchOptions.headers.Accept;

	}

	beforeEach( () => {

		// the plugin and the renderer resolve the layer.json url against the page location
		const location = { href: 'https://example.com/' };
		vi.stubGlobal( 'location', location );
		vi.stubGlobal( 'window', { location } );

	} );

	afterEach( () => {

		vi.unstubAllGlobals();

	} );

	it( 'should request the layer extensions on the quantized-mesh media range.', async () => {

		const accept = await getAcceptHeaderForLayer( {
			tiles: [ '{z}/{x}/{y}.terrain?v={version}' ],
			maxzoom: 2,
			extensions: [ 'octvertexnormals', 'metadata' ],
		} );

		expect( accept ).toBe( 'application/vnd.quantized-mesh;extensions=octvertexnormals-metadata,application/octet-stream;q=0.9' );

	} );

	it( 'should request no extensions when the layer lists none.', async () => {

		const accept = await getAcceptHeaderForLayer( {
			tiles: [ '{z}/{x}/{y}.terrain?v={version}' ],
			maxzoom: 2,
		} );

		expect( accept ).toBe( 'application/vnd.quantized-mesh,application/octet-stream;q=0.9' );

	} );

	it( 'should use the tile y coordinate directly for tms layers.', async () => {

		const layer = {
			tiles: [ '{z}/{x}/{y}.terrain?v={version}' ],
			maxzoom: 1,
			available: [
				[ { startX: 0, endX: 0, startY: 0, endY: 0 } ],
				[ { startX: 0, endX: 1, startY: 0, endY: 1 } ],
			],
		};
		const { plugin } = await loadLayer( layer );
		const child = plugin.createChild( 1, 0, 0, plugin.layer.available );
		expect( child.content.uri ).toBe( '1/0/0.terrain?v=1' );

	} );

	it( 'should flip the tile y coordinate for slippyMap layers.', async () => {

		const layer = {
			tiles: [ '{z}/{x}/{y}.terrain?v={version}' ],
			maxzoom: 1,
			scheme: 'slippyMap',
			available: [
				[ { startX: 0, endX: 0, startY: 0, endY: 0 } ],
				[ { startX: 0, endX: 1, startY: 0, endY: 1 } ],
			],
		};
		const { plugin } = await loadLayer( layer );
		const child = plugin.createChild( 1, 0, 0, plugin.layer.available );
		expect( child.content.uri ).toBe( '1/0/1.terrain?v=1' );

	} );

} );
