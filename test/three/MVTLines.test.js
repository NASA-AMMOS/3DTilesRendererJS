import { describe, it, expect, beforeEach } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { WGS84_ELLIPSOID } from '../../src/three/renderer/math/GeoConstants.js';
import { MVTLines, clipPathToRange } from '../../src/three/plugins/mvt/MVTLines.js';

const DEG = Math.PI / 180;
const LAT = 41.6 * DEG;
const LON = - 0.9 * DEG;
const STEP = 0.001 * DEG;

// a settled line of samples running east from LAT, LON at the given heights
function createLine( heights, properties = { kind: 'road' } ) {

	const line = {
		layer: 'roads',
		properties,
		enabled: true,
		ready: true,
		positionsVersion: 1,
		range: [ LON - 1, LAT - 1, LON + 1, LAT + 1 ],
		lat: [],
		lon: [],
		positions: [],
	};

	heights.forEach( ( height, i ) => {

		line.lat.push( LAT );
		line.lon.push( LON + i * STEP );
		line.positions.push( WGS84_ELLIPSOID.getCartographicToPosition( LAT, LON + i * STEP, height, new Vector3() ) );

	} );

	return line;

}

function createCamera( height ) {

	const camera = new PerspectiveCamera();
	WGS84_ELLIPSOID.getCartographicToPosition( LAT, LON, height, camera.position );
	camera.updateMatrixWorld();
	return camera;

}

function drawnIndexCount( lines ) {

	return lines.group.children[ 0 ].geometry.drawRange.count;

}

describe( 'clipPathToRange', () => {

	it( 'splits a path into the fractional runs inside the range.', () => {

		const lat = [ 0, 0, 0, 0 ];
		const lon = [ - 1, 1, 3, 5 ];
		expect( clipPathToRange( lat, lon, [ 0, - 1, 4, 1 ] ) ).toEqual( [[ 0.5, 1, 2, 2.5 ]] );

	} );

	it( 'returns separate runs for a path that leaves and re-enters the range.', () => {

		const lat = [ 0, 2, 0 ];
		const lon = [ 0, 1, 2 ];
		expect( clipPathToRange( lat, lon, [ - 1, - 1, 3, 1 ] ) ).toEqual( [[ 0, 0.5 ], [ 1.5, 2 ]] );

	} );

	it( 'returns no runs for a path outside the range.', () => {

		expect( clipPathToRange( [ 5, 5 ], [ 5, 6 ], [ 0, 0, 1, 1 ] ) ).toEqual( [] );

	} );

} );

describe( 'MVTLines', () => {

	let style;
	let lines;
	beforeEach( () => {

		style = { stroke: '#ffffff', lineWidth: 8, maxDistance: 2000 };
		lines = new MVTLines( { getStyle: () => style } );

	} );

	it( 'draws a line only once its tile is displayed exclusively.', () => {

		const line = createLine( [ 10, 10, 10 ] );
		lines.add( [ line ] );
		lines.update( createCamera( 500 ), WGS84_ELLIPSOID );
		expect( drawnIndexCount( lines ) ).toBe( 0 );

		lines.setDisplayed( line, true );
		lines.update( createCamera( 500 ), WGS84_ELLIPSOID );
		expect( drawnIndexCount( lines ) ).toBeGreaterThan( 0 );
		expect( lines.changed ).toBe( true );

		lines.delete( [ line ] );
		expect( drawnIndexCount( lines ) ).toBe( 0 );

	} );

	it( 'does not draw lines without a line width, or past their draw distance.', () => {

		const line = createLine( [ 10, 10, 10 ] );
		style = { stroke: '#ffffff' };
		lines.add( [ line ] );
		lines.setDisplayed( line, true );
		lines.update( createCamera( 500 ), WGS84_ELLIPSOID );
		expect( drawnIndexCount( lines ) ).toBe( 0 );

		style = { stroke: '#ffffff', lineWidth: 8, maxDistance: 100 };
		lines.updateStyles();
		lines.update( createCamera( 500 ), WGS84_ELLIPSOID );
		expect( drawnIndexCount( lines ) ).toBe( 0 );

		lines.update( createCamera( 50 ), WGS84_ELLIPSOID );
		expect( drawnIndexCount( lines ) ).toBeGreaterThan( 0 );

	} );

	it( 'caps steep blips left by settling onto trees or cars.', () => {

		// samples are about 83 m apart, so a 25% grade allows about 21 m of climb between them
		const line = createLine( [ 10, 200, 10 ] );
		lines.add( [ line ] );
		lines.setDisplayed( line, true );
		lines.update( createCamera( 500 ), WGS84_ELLIPSOID );

		const position = lines.group.children[ 0 ].geometry.getAttribute( 'position' );
		const middle = new Vector3().fromBufferAttribute( position, 2 ).add( lines.group.position );
		const { height } = WGS84_ELLIPSOID.getPositionToCartographic( middle, {} );
		expect( height ).toBeGreaterThan( 25 );
		expect( height ).toBeLessThan( 35 );

	} );

} );
