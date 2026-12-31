import { PNTSLoader } from '../../src/three/renderer/loaders/PNTSLoader.js';

const POINTS_LENGTH = 2;
const POSITIONS = new Float32Array( [ 0, 0, 0, 1, 1, 1 ] );

// Builds a pnts tile from a feature table header and binary body. The header JSON is
// padded with spaces so the binary body starts on an 8 byte boundary, as the spec requires.
function createPntsBuffer( header, binaryBody ) {

	let json = JSON.stringify( header );
	while ( json.length % 8 !== 0 ) {

		json += ' ';

	}

	const headerBytes = new TextEncoder().encode( json );
	const bodyBytes = new Uint8Array( binaryBody );
	const byteLength = 28 + headerBytes.byteLength + bodyBytes.byteLength;

	const buffer = new ArrayBuffer( byteLength );
	const dataView = new DataView( buffer );
	const bytes = new Uint8Array( buffer );

	bytes.set( new TextEncoder().encode( 'pnts' ), 0 );
	dataView.setUint32( 4, 1, true );
	dataView.setUint32( 8, byteLength, true );
	dataView.setUint32( 12, headerBytes.byteLength, true );
	dataView.setUint32( 16, bodyBytes.byteLength, true );
	dataView.setUint32( 20, 0, true );
	dataView.setUint32( 24, 0, true );

	bytes.set( headerBytes, 28 );
	bytes.set( bodyBytes, 28 + headerBytes.byteLength );

	return buffer;

}

// Builds a tile whose normals are oct encoded under the "NORMAL_OCT16P" semantic.
function createOctNormalTile( octPairs ) {

	const encoded = new Uint8Array( octPairs.flat() );
	const body = new Uint8Array( POSITIONS.byteLength + encoded.byteLength );
	body.set( new Uint8Array( POSITIONS.buffer ), 0 );
	body.set( encoded, POSITIONS.byteLength );

	return createPntsBuffer( {
		POINTS_LENGTH,
		POSITION: { byteOffset: 0 },
		NORMAL_OCT16P: { byteOffset: POSITIONS.byteLength },
	}, body );

}

// Builds a tile whose normals are stored uncompressed under the "NORMAL" semantic.
function createNormalTile( normals ) {

	const floats = new Float32Array( normals.flat() );
	const body = new Uint8Array( POSITIONS.byteLength + floats.byteLength );
	body.set( new Uint8Array( POSITIONS.buffer ), 0 );
	body.set( new Uint8Array( floats.buffer ), POSITIONS.byteLength );

	return createPntsBuffer( {
		POINTS_LENGTH,
		POSITION: { byteOffset: 0 },
		NORMAL: { byteOffset: POSITIONS.byteLength },
	}, body );

}

describe( 'PNTSLoader', () => {

	it( 'should decode normals stored under the "NORMAL_OCT16P" semantic', async () => {

		// ( 127.5, 127.5 ) is the center of the projected octahedron, so 128 is
		// just inside it, and ( 255, 128 ) is the midpoint of its right edge.
		const buffer = createOctNormalTile( [[ 128, 128 ], [ 255, 128 ]] );
		const { scene } = await new PNTSLoader().parse( buffer );
		const normal = scene.geometry.getAttribute( 'normal' );

		expect( normal ).not.toBe( undefined );
		expect( normal.count ).toBe( POINTS_LENGTH );

		expect( normal.getX( 0 ) ).toBeCloseTo( 0, 2 );
		expect( normal.getY( 0 ) ).toBeCloseTo( 0, 2 );
		expect( normal.getZ( 0 ) ).toBeCloseTo( 1, 2 );

		expect( normal.getX( 1 ) ).toBeCloseTo( 1, 2 );
		expect( normal.getY( 1 ) ).toBeCloseTo( 0, 2 );
		expect( normal.getZ( 1 ) ).toBeCloseTo( 0, 2 );

	} );

	it( 'should read uncompressed normals stored under the "NORMAL" semantic', async () => {

		const buffer = createNormalTile( [[ 0, 0, 1 ], [ 1, 0, 0 ]] );
		const { scene } = await new PNTSLoader().parse( buffer );
		const normal = scene.geometry.getAttribute( 'normal' );

		expect( normal ).not.toBe( undefined );
		expect( Array.from( normal.array ) ).toEqual( [ 0, 0, 1, 1, 0, 0 ] );

	} );

	it( 'should convert "CONSTANT_RGBA" to a material color and opacity in the 0 to 1 range', async () => {

		const buffer = createPntsBuffer( {
			POINTS_LENGTH,
			POSITION: { byteOffset: 0 },
			CONSTANT_RGBA: [ 255, 51, 0, 102 ],
		}, POSITIONS.buffer );
		const { scene } = await new PNTSLoader().parse( buffer );
		const { color, opacity, transparent } = scene.material;

		expect( color.r ).toBeCloseTo( 1 );
		expect( color.g ).toBeCloseTo( 0.2 );
		expect( color.b ).toBeCloseTo( 0 );
		expect( opacity ).toBeCloseTo( 0.4 );
		expect( transparent ).toBe( true );

	} );

	it( 'should read "CONSTANT_RGBA" from the binary body', async () => {

		const body = new Uint8Array( POSITIONS.byteLength + 4 );
		body.set( new Uint8Array( POSITIONS.buffer ), 0 );
		body.set( [ 255, 51, 0, 102 ], POSITIONS.byteLength );

		const buffer = createPntsBuffer( {
			POINTS_LENGTH,
			POSITION: { byteOffset: 0 },
			CONSTANT_RGBA: { byteOffset: POSITIONS.byteLength },
		}, body );
		const { scene } = await new PNTSLoader().parse( buffer );
		const { color, opacity } = scene.material;

		expect( color.r ).toBeCloseTo( 1 );
		expect( color.g ).toBeCloseTo( 0.2 );
		expect( color.b ).toBeCloseTo( 0 );
		expect( opacity ).toBeCloseTo( 0.4 );

	} );

	it( 'should read the quantized volume scale and offset from the binary body', async () => {

		const volume = new Float32Array( [ 2, 4, 6, 10, 20, 30 ] );
		const quantized = new Uint16Array( [ 0, 0, 0, 65535, 65535, 65535 ] );
		const body = new Uint8Array( volume.byteLength + quantized.byteLength );
		body.set( new Uint8Array( quantized.buffer ), 0 );
		body.set( new Uint8Array( volume.buffer ), quantized.byteLength );

		const buffer = createPntsBuffer( {
			POINTS_LENGTH,
			POSITION_QUANTIZED: { byteOffset: 0 },
			QUANTIZED_VOLUME_SCALE: { byteOffset: quantized.byteLength },
			QUANTIZED_VOLUME_OFFSET: { byteOffset: quantized.byteLength + 12 },
		}, body );
		const { scene } = await new PNTSLoader().parse( buffer );

		expect( Array.from( scene.geometry.attributes.position.array ) ).toEqual( [ 0, 0, 0, 2, 4, 6 ] );
		expect( scene.position.toArray() ).toEqual( [ 10, 20, 30 ] );

	} );

} );
