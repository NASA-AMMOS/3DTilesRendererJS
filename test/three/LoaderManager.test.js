import { LoadingManager } from 'three';
import { B3DMLoader } from '../../src/three/renderer/loaders/B3DMLoader.js';
import { PNTSLoader } from '../../src/three/renderer/loaders/PNTSLoader.js';
import { I3DMLoader } from '../../src/three/renderer/loaders/I3DMLoader.js';
import { CMPTLoader } from '../../src/three/renderer/loaders/CMPTLoader.js';
import { QuantizedMeshLoader } from '../../src/three/plugins/loaders/QuantizedMeshLoader.js';
import { WMSCapabilitiesLoader } from '../../src/three/plugins/loaders/WMSCapabilitiesLoader.js';
import { WMTSCapabilitiesLoader } from '../../src/three/plugins/loaders/WMTSCapabilitiesLoader.js';

const URL = 'https://example.com/tile';
const LOADERS = [
	B3DMLoader,
	PNTSLoader,
	I3DMLoader,
	CMPTLoader,
	QuantizedMeshLoader,
	WMSCapabilitiesLoader,
	WMTSCapabilitiesLoader,
];

// Records the order of the manager events
function createManager() {

	const events = [];
	const manager = new LoadingManager(
		() => events.push( 'load' ),
		url => events.push( `progress ${ url }` ),
		url => events.push( `error ${ url }` ),
	);
	manager.onStart = url => events.push( `start ${ url }` );

	return { manager, events };

}

describe( 'Loader LoadingManager events', () => {

	afterEach( () => {

		vi.unstubAllGlobals();

	} );

	it.each( LOADERS )( 'should report a finished load after the content is parsed with %o.', async Loader => {

		vi.stubGlobal( 'fetch', async () => new Response( new ArrayBuffer( 8 ) ) );

		const { manager, events } = createManager();
		const loader = new Loader( manager );
		loader.parse = async () => {

			// let any early "itemEnd" call run first
			await new Promise( resolve => setTimeout( resolve ) );
			events.push( 'parsed' );
			return 'result';

		};

		await expect( loader.loadAsync( URL ) ).resolves.toBe( 'result' );
		expect( events ).toEqual( [ `start ${ URL }`, 'parsed', `progress ${ URL }`, 'load' ] );

	} );

	it.each( LOADERS )( 'should report a failed load with %o.', async Loader => {

		vi.stubGlobal( 'fetch', async () => new Response( null, { status: 404 } ) );

		const { manager, events } = createManager();
		const loader = new Loader( manager );

		await expect( loader.loadAsync( URL ) ).rejects.toThrow( '404' );
		expect( events ).toEqual( [ `start ${ URL }`, `error ${ URL }`, `progress ${ URL }`, 'load' ] );

	} );

	it( 'should report a parse error.', async () => {

		vi.stubGlobal( 'fetch', async () => new Response( new ArrayBuffer( 8 ) ) );

		const { manager, events } = createManager();
		const loader = new B3DMLoader( manager );
		loader.parse = () => {

			throw new Error( 'invalid tile' );

		};

		await expect( loader.loadAsync( URL ) ).rejects.toThrow( 'invalid tile' );
		expect( events ).toContain( `error ${ URL }` );

	} );

} );
