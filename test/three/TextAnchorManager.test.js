import { describe, it, expect } from 'vitest';
import { LineAnnotation } from '../../src/three/plugins/mvt/annotations/LineAnnotation.js';
import { TextAnchorManager } from '../../src/three/plugins/mvt/TextAnchorManager.js';

function createLine( id, text ) {

	const line = new LineAnnotation();
	line.id = id;
	line.text = text;
	line.lodLevel = 0;
	line.range = [ - 1, - 1, 1, 1 ];
	line.lat = [ 0, 0 ];
	line.lon = [ - 0.5, 0.5 ];
	line.generateAnchors( 0.25 );
	return line;

}

describe( 'TextAnchorManager', () => {

	it( 'creates anchors only for lines with text', () => {

		const manager = new TextAnchorManager();
		const named = createLine( 'named', 'Main Street' );
		const unnamed = createLine( 'unnamed', '' );
		manager.addLines( [ named, unnamed ] );

		expect( manager.lines.size ).toBe( 2 );
		expect( named.anchorCount ).toBeGreaterThan( 0 );
		expect( named.anchorPositions.every( position => position.ref !== null ) ).toBe( true );
		expect( unnamed.anchorCount ).toBeGreaterThan( 0 );
		expect( unnamed.anchorPositions.every( position => position.ref === null ) ).toBe( true );
		expect( manager.anchors.size ).toBe( named.anchorCount );

	} );

	it( 'creates and drops anchors when a line is added again with different text', () => {

		const manager = new TextAnchorManager();
		const line = createLine( 'line', '' );
		manager.addLines( [ line ] );
		expect( manager.anchors.size ).toBe( 0 );

		manager.deleteLines( [ line ] );
		line.text = 'Main Street';
		manager.addLines( [ line ] );
		expect( manager.anchors.size ).toBe( line.anchorCount );

		manager.deleteLines( [ line ] );
		line.text = '';
		manager.addLines( [ line ] );
		manager.update();
		expect( manager.anchors.size ).toBe( 0 );
		expect( manager.removed.size ).toBe( line.anchorCount );
		expect( manager.lines.size ).toBe( 1 );

	} );

} );
