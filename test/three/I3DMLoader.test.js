import { Matrix4, Vector3 } from 'three';
import { I3DMLoader } from '../../src/three/renderer/loaders/I3DMLoader.js';
import { WGS84_ELLIPSOID } from '../../src/three/renderer/math/GeoConstants.js';

// a single triangle without a buffer, since only the instance transforms are tested
const GLTF = {
	asset: { version: '2.0' },
	scene: 0,
	scenes: [ { nodes: [ 0 ] } ],
	nodes: [ { mesh: 0 } ],
	meshes: [ { primitives: [ { attributes: { POSITION: 0 } } ] } ],
	accessors: [ { componentType: 5126, count: 3, type: 'VEC3', min: [ 0, 0, 0 ], max: [ 0, 0, 0 ] } ],
};

const LAT = 0.5;
const LON = 1;

// Builds an i3dm tile with one instance on the surface of the WGS84 ellipsoid. "properties" maps
// feature table semantics to typed arrays that are written to the binary body.
function createI3dmBuffer( globals, properties = {} ) {

	const center = WGS84_ELLIPSOID.getCartographicToPosition( LAT, LON, 0, new Vector3() );
	const arrays = { POSITION: new Float32Array( center.toArray() ), ...properties };
	const header = { INSTANCES_LENGTH: 1, ...globals };
	const body = [];
	for ( const key in arrays ) {

		header[ key ] = { byteOffset: body.length };
		body.push( ...new Uint8Array( arrays[ key ].buffer ) );

	}

	// pad with spaces so the binary body starts on an 8 byte boundary, as the spec requires
	let json = JSON.stringify( header );
	json = json.padEnd( Math.ceil( json.length / 8 ) * 8, ' ' );

	const headerBytes = new TextEncoder().encode( json );
	const gltfBytes = new TextEncoder().encode( JSON.stringify( GLTF ) );
	const byteLength = 32 + headerBytes.length + body.length + gltfBytes.length;

	const buffer = new ArrayBuffer( byteLength );
	const dataView = new DataView( buffer );
	const bytes = new Uint8Array( buffer );

	bytes.set( new TextEncoder().encode( 'i3dm' ), 0 );
	dataView.setUint32( 4, 1, true );
	dataView.setUint32( 8, byteLength, true );
	dataView.setUint32( 12, headerBytes.length, true );
	dataView.setUint32( 16, body.length, true );
	dataView.setUint32( 28, 1, true );

	bytes.set( headerBytes, 32 );
	bytes.set( body, 32 + headerBytes.length );
	bytes.set( gltfBytes, 32 + headerBytes.length + body.length );

	return buffer;

}

async function getInstanceAxes( buffer ) {

	const { scene } = await new I3DMLoader().parse( buffer );
	const matrix = new Matrix4();
	scene.children[ 0 ].getMatrixAt( 0, matrix );

	const right = new Vector3();
	const up = new Vector3();
	matrix.extractBasis( right, up, new Vector3() );
	return { right, up };

}

describe( 'I3DMLoader', () => {

	const Y_AXIS = new Vector3( 0, 1, 0 );
	const Z_AXIS = new Vector3( 0, 0, 1 );

	it( 'should orient instances with "EAST_NORTH_UP" when they have no normals.', async () => {

		const { right, up } = await getInstanceAxes( createI3dmBuffer( { EAST_NORTH_UP: true } ) );

		const east = new Vector3();
		const north = new Vector3();
		WGS84_ELLIPSOID.getEastNorthUpAxes( LAT, LON, east, north, new Vector3() );
		expect( right.distanceTo( east ) ).toBeCloseTo( 0, 4 );
		expect( up.distanceTo( north ) ).toBeCloseTo( 0, 4 );

	} );

	it( 'should use "NORMAL_UP" and "NORMAL_RIGHT" over "EAST_NORTH_UP".', async () => {

		const { right, up } = await getInstanceAxes( createI3dmBuffer( { EAST_NORTH_UP: true }, {
			NORMAL_UP: new Float32Array( Z_AXIS.toArray() ),
			NORMAL_RIGHT: new Float32Array( Y_AXIS.toArray() ),
		} ) );

		expect( right.distanceTo( Y_AXIS ) ).toBeCloseTo( 0, 4 );
		expect( up.distanceTo( Z_AXIS ) ).toBeCloseTo( 0, 4 );

	} );

	it( 'should use "NORMAL_UP_OCT32P" and "NORMAL_RIGHT_OCT32P" over "EAST_NORTH_UP".', async () => {

		// ( 32768, 32768 ) decodes to +z and ( 32768, 65535 ) to +y
		const { right, up } = await getInstanceAxes( createI3dmBuffer( { EAST_NORTH_UP: true }, {
			NORMAL_UP_OCT32P: new Uint16Array( [ 32768, 32768 ] ),
			NORMAL_RIGHT_OCT32P: new Uint16Array( [ 32768, 65535 ] ),
		} ) );

		expect( right.distanceTo( Y_AXIS ) ).toBeCloseTo( 0, 4 );
		expect( up.distanceTo( Z_AXIS ) ).toBeCloseTo( 0, 4 );

	} );

} );
