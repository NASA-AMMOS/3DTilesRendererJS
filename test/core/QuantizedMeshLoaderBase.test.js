import { QuantizedMeshLoaderBase } from '../../src/core/plugins/loaders/QuantizedMeshLoaderBase.js';

describe( 'QuantizedMeshLoaderBase', () => {

	afterEach( () => {

		vi.unstubAllGlobals();

	} );

	it( 'should send the extensions on the quantized-mesh media range when loading.', async () => {

		const fetch = vi.fn( () => Promise.reject( new Error( 'no network in tests' ) ) );
		vi.stubGlobal( 'fetch', fetch );

		const loader = new QuantizedMeshLoaderBase();
		await expect( loader.loadAsync( 'https://example.com/0/0/0.terrain' ) ).rejects.toThrow();

		const [ , options ] = fetch.mock.calls[ 0 ];
		expect( options.headers.Accept ).toBe( 'application/vnd.quantized-mesh;extensions=octvertexnormals-watermask-metadata,application/octet-stream;q=0.9' );

	} );

} );
