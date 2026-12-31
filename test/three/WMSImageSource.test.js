import { WMSImageSource } from '../../src/three/plugins/images/sources/WMSImageSource.js';

function getUrl( url ) {

	const source = new WMSImageSource( { url, layer: 'roads' } );
	source.init();

	return new URL( source.getUrl( 0, 0, 0 ) );

}

describe( 'WMSImageSource', () => {

	it( 'should keep the parameters of the service url.', () => {

		const url = getUrl( 'https://localhost/cgi-bin/mapserv?map=/maps/world.map&token=a%2Bb&' );
		expect( url.pathname ).toBe( '/cgi-bin/mapserv' );
		expect( url.searchParams.get( 'map' ) ).toBe( '/maps/world.map' );
		expect( url.searchParams.get( 'token' ) ).toBe( 'a+b' );
		expect( url.searchParams.get( 'REQUEST' ) ).toBe( 'GetMap' );
		expect( url.searchParams.get( 'LAYERS' ) ).toBe( 'roads' );

	} );

	it( 'should replace the parameters it sets regardless of case.', () => {

		const { searchParams } = getUrl( 'https://localhost/wms?service=WMS&request=GetCapabilities&Version=1.1.1' );
		const keys = [ ...searchParams.keys() ].map( key => key.toUpperCase() );
		expect( new Set( keys ).size ).toBe( keys.length );
		expect( searchParams.get( 'REQUEST' ) ).toBe( 'GetMap' );
		expect( searchParams.get( 'VERSION' ) ).toBe( '1.3.0' );

	} );

} );
