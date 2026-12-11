import { TilesRenderer } from '../../src/three/renderer/tiles/TilesRenderer.js';
import { QuantizedMeshPlugin } from '../../src/three/plugins/QuantizedMeshPlugin.js';

describe( 'QuantizedMeshPlugin', () => {

	// loads the given layer.json and returns the Accept header used for the tile requests after it
	async function getAcceptHeaderForLayer( layer ) {

		const tiles = new TilesRenderer( 'https://example.com/terrain/layer.json' );
		const plugin = new QuantizedMeshPlugin();
		tiles.registerPlugin( plugin );

		// answers the layer.json request
		tiles.registerPlugin( {
			fetchData: () => Promise.resolve( new Response( JSON.stringify( layer ) ) ),
		} );

		await plugin.loadRootTileset();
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

} );
