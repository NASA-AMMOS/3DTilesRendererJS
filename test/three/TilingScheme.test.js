import { TilingScheme } from '../../src/three/plugins/images/utils/TilingScheme.js';
import { ProjectionScheme } from '../../src/three/plugins/images/utils/ProjectionScheme.js';

describe( 'TilingScheme', () => {

	it( 'should allow for automatically building levels.', () => {

		const scheme = new TilingScheme();
		scheme.generateLevels( 10, 1, 2, {
			minLevel: 5,
			tilePixelWidth: 128,
			tilePixelHeight: 128,
		} );

		expect( scheme.minLevel ).toBe( 5 );
		expect( scheme.maxLevel ).toBe( 9 );
		expect( scheme.levelCount ).toBe( 10 );
		expect( scheme.aspectRatio ).toBe( 0.5 );
		expect( scheme.contentBounds ).toEqual( [ 0, 0, 1, 1 ] );
		expect( scheme.getLevel( 4 ) ).toEqual( null );

		const maxLevel = scheme.getLevel( 9 );
		expect( maxLevel.tilePixelWidth ).toEqual( 128 );
		expect( maxLevel.tilePixelHeight ).toEqual( 128 );
		expect( maxLevel.pixelWidth ).toEqual( 128 * 2 ** 9 );
		expect( maxLevel.pixelHeight ).toEqual( 128 * 2 * 2 ** 9 );
		expect( maxLevel.tileCountX ).toEqual( 2 ** 9 );
		expect( maxLevel.tileCountY ).toEqual( 2 * 2 ** 9 );

	} );

	it( 'should report the bounds of a specific tile correctly.', () => {

		const scheme = new TilingScheme();
		scheme.generateLevels( 3, 2, 1 );

		expect( scheme.getContentBounds() ).toEqual( [ 0, 0, 1, 1 ] );
		expect( scheme.getContentBounds( true ) ).toEqual( [ 0, 0, 1, 1 ] );
		expect( scheme.getTileBounds( 0, 0, 0 ) ).toEqual( [ 0, 0, 0.5, 1 ] );
		expect( scheme.getTileBounds( 0, 0, 1 ) ).toEqual( [ 0, 0, 0.25, 0.5 ] );

	} );

	it( 'should limit the loadable tiles by the bounds.', () => {

		const scheme = new TilingScheme();
		scheme.generateLevels( 3, 2, 1 );
		scheme.setContentBounds( 0, 0, 0.7, 0.7 );

		expect( scheme.getTileExists( 0, 0, 0 ) ).toBe( true );
		expect( scheme.getTileExists( 1, 0, 0 ) ).toBe( true );

		expect( scheme.getTileExists( 0, 0, 1 ) ).toBe( true );
		expect( scheme.getTileExists( 3, 0, 1 ) ).toBe( false );

	} );

	it( 'should report a tile that only touches the content bounds edge as not existing.', () => {

		const scheme = new TilingScheme();
		scheme.generateLevels( 3, 2, 1 );
		scheme.setContentBounds( 0, 0, 0.5, 1 );

		expect( scheme.getTileExists( 0, 0, 0 ) ).toBe( true );
		expect( scheme.getTileExists( 1, 0, 0 ) ).toBe( false );

	} );

	it( 'should report only the tiles that exist in a given range.', () => {

		const scheme = new TilingScheme();
		scheme.generateLevels( 3, 2, 1 );

		expect( scheme.getTilesInRange( 0, 0, 0.5, 0.5, 2 ) ).toEqual( [ 0, 0, 4, 2 ] );
		expect( scheme.getTilesInRange( 0, 0, 1, 1, 2 ) ).toEqual( [ 0, 0, 7, 3 ] );

		scheme.setContentBounds( 0.3, 0.3, 0.7, 0.7 );
		expect( scheme.getTilesInRange( 0, 0, 0.5, 0.5, 2 ) ).toEqual( [ 2, 1, 4, 2 ] );

	} );

	it( 'should support inferring tile bounds by projection scheme.', () => {

		const scheme = new TilingScheme();
		scheme.generateLevels( 3, 2, 1 );
		scheme.setProjection( new ProjectionScheme() );

		expect( scheme.getContentBounds() ).toEqual( [ - Math.PI, - Math.PI / 2, Math.PI, Math.PI / 2 ] );
		expect( scheme.getContentBounds( true ) ).toEqual( [ 0, 0, 1, 1 ] );
		expect( scheme.fromCartographicToNormalized( - Math.PI, - Math.PI / 2 ) ).toEqual( [ 0, 0 ] );
		expect( scheme.fromCartographicToNormalized( 0, 0 ) ).toEqual( [ 0.5, 0.5 ] );

	} );

	it( 'should correctly support tiling sampling outside the valid range.', () => {

		const scheme = new TilingScheme();
		scheme.generateLevels( 3, 1, 1 );

		expect( scheme.getTileAtPoint( - 0.25, - 0.25, 1, true ) ).toEqual( [ - 1, - 1 ] );

	} );

	it( 'should correctly support flipY variable.', () => {

		const scheme = new TilingScheme();
		scheme.generateLevels( 3, 1, 1 );
		scheme.flipY = true;

		expect( scheme.getTileAtPoint( - 0.25, - 0.25, 1, true ) ).toEqual( [ - 1, 2 ] );
		expect( scheme.getTileAtPoint( 0, 0, 1, true ) ).toEqual( [ 0, 1 ] );

	} );

	it( 'should return the tile that covers a point when flipped images have a partial last row.', () => {

		// 600 / 256 is 2.34 rows, so the last row only covers the 88 pixels at the bottom of the image
		const scheme = new TilingScheme();
		scheme.flipY = true;
		scheme.setLevel( 0, {
			tileCountX: 4,
			tileCountY: 3,
			pixelWidth: 1000,
			pixelHeight: 600,
		} );

		for ( let x = 0; x < 4; x ++ ) {

			for ( let y = 0; y < 3; y ++ ) {

				const [ minX, minY, maxX, maxY ] = scheme.getTileBounds( x, y, 0 );
				expect( scheme.getTileAtPoint( ( minX + maxX ) / 2, ( minY + maxY ) / 2, 0 ) ).toEqual( [ x, y ] );

			}

		}

		// 360 to 480 pixels from the top, which is inside the second row
		expect( scheme.getTilesInRange( 0, 0.2, 1, 0.4, 0 ) ).toEqual( [ 0, 1, 3, 1 ] );

	} );

	it( 'should correctly report tile indices relative to level tile bounds.', () => {

		const scheme = new TilingScheme();
		scheme.setLevel( 0, {
			tileCountX: 4,
			tileCountY: 4,
			tileBounds: [ 0.5, 0.5, 1, 1 ],
		} );

		expect( scheme.getTileAtPoint( 0.5, 0.5, 0 ) ).toEqual( [ 0, 0 ] );
		expect( scheme.getTileAtPoint( 0.9, 0.75, 0 ) ).toEqual( [ 3, 2 ] );
		expect( scheme.getTileAtPoint( 1.1, 0, 0 ) ).toEqual( [ 4, - 4 ] );
		expect( scheme.getTileAtPoint( 1.13, - 0.1, 0 ) ).toEqual( [ 5, - 5 ] );

		scheme.flipY = true;
		expect( scheme.getTileAtPoint( 0.5, 0.5, 0 ) ).toEqual( [ 0, 3 ] );
		expect( scheme.getTileAtPoint( 0.9, 0.75, 0 ) ).toEqual( [ 3, 1 ] );
		expect( scheme.getTileAtPoint( 1.1, 0, 0 ) ).toEqual( [ 4, 7 ] );
		expect( scheme.getTileAtPoint( 1.13, - 0.1, 0 ) ).toEqual( [ 5, 8 ] );

	} );

	it( 'should report an empty set of tiles if the requested range is outside the level tile bounds.', () => {

		const scheme = new TilingScheme();
		scheme.setLevel( 0, {
			tileCountX: 4,
			tileCountY: 4,
			tileBounds: [ 0.5, 0.5, 1.5, 1.5 ],
		} );

		expect( scheme.getTilesInRange( 0, 0, 0.25, 0.25, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );
		expect( scheme.getTilesInRange( 1.75, 1.75, 2, 2, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );
		expect( scheme.getTilesInRange( 0, 1.75, 2, 2, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );
		expect( scheme.getTilesInRange( 1.75, 0, 2, 2, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );

	} );

	it( 'should report an empty set of tiles if the requested range is outside the tiling scheme content bounds.', () => {

		const scheme = new TilingScheme();
		scheme.setContentBounds( 0.5, 0.5, 1.5, 1.5 );
		scheme.setLevel( 0, {
			tileCountX: 4,
			tileCountY: 4,
		} );

		expect( scheme.getTilesInRange( 0, 0, 0.25, 0.25, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );
		expect( scheme.getTilesInRange( 1.75, 1.75, 2, 2, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );
		expect( scheme.getTilesInRange( 0, 1.75, 2, 2, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );
		expect( scheme.getTilesInRange( 1.75, 0, 2, 2, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );

	} );

	it( 'should correctly report the set of tiles in a range relative to level tile bounds.', () => {

		const scheme = new TilingScheme();
		scheme.setLevel( 0, {
			tileCountX: 4,
			tileCountY: 4,
			tileBounds: [ 0.5, 0.5, 1.5, 1.5 ],
		} );

		expect( scheme.getTilesInRange( 0, 0, 0.5, 0.5, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );
		expect( scheme.getTilesInRange( 0, 0, 0.75, 0.75, 0 ) ).toEqual( [ 0, 0, 1, 1 ] );
		expect( scheme.getTilesInRange( 0, 0, 1, 1, 0 ) ).toEqual( [ 0, 0, 2, 2 ] );
		expect( scheme.getTilesInRange( 0.5, 0.5, 1, 1, 0 ) ).toEqual( [ 0, 0, 2, 2 ] );
		expect( scheme.getTilesInRange( 0.5, 0.5, 2, 2, 0 ) ).toEqual( [ 0, 0, 2, 2 ] );

		scheme.flipY = true;
		expect( scheme.getTilesInRange( 0, 0, 0.5, 0.5, 0 ) ).toEqual( [ 0, 0, - 1, - 1 ] );
		expect( scheme.getTilesInRange( 0, 0, 0.75, 0.75, 0 ) ).toEqual( [ 0, 2, 1, 3 ] );
		expect( scheme.getTilesInRange( 0.5, 0.5, 1, 1, 0 ) ).toEqual( [ 0, 1, 2, 3 ] );
		expect( scheme.getTilesInRange( 0.5, 0.5, 2, 2, 0 ) ).toEqual( [ 0, 1, 2, 3 ] );

	} );

	it( 'should correctly report the tile bounds when a levels bounds are larger.', () => {

		const scheme = new TilingScheme();
		scheme.setLevel( 0, {
			tileCountX: 2,
			tileCountY: 1,
			tileBounds: [ 0, 0, 1.5, 1.5 ],
		} );

		expect( scheme.getTileBounds( 0, 0, 0, false, true ) ).toEqual( [ 0, 0, 0.75, 1 ] );
		expect( scheme.getTileBounds( 0, 0, 0, false, false ) ).toEqual( [ 0, 0, 0.75, 1.5 ] );
		expect( scheme.getTileBounds( 1, 0, 0, false, true ) ).toEqual( [ 0.75, 0, 1, 1 ] );
		expect( scheme.getTileBounds( 1, 0, 0, false, false ) ).toEqual( [ 0.75, 0, 1.5, 1.5 ] );

	} );

	it( 'should correctly compute tile indices when pixelWidth is not a multiple of tilePixelWidth.', () => {

		// 300 total pixels, 256 per tile → 2 tiles where the last is partial
		// tile 0 covers pixels [0, 256)  → normalized [0, 256/300)  ≈ [0, 0.853)
		// tile 1 covers pixels [256, 300) → normalized [256/300, 1]
		const scheme = new TilingScheme();
		scheme.setLevel( 0, {
			tileCountX: 2,
			tileCountY: 2,
			pixelWidth: 300,
			pixelHeight: 300,
			tilePixelWidth: 256,
			tilePixelHeight: 256,
		} );

		// normalized 0.6 → pixel 180 → tile 0 (not tile 1 as old 1/tileCount stride would give)
		expect( scheme.getTileAtPoint( 0.6, 0.4, 0, true ) ).toEqual( [ 0, 0 ] );
		expect( scheme.getTileAtPoint( 0.4, 0.6, 0, true ) ).toEqual( [ 0, 0 ] );

		// normalized 0.9 → pixel 270 → tile 1
		expect( scheme.getTileAtPoint( 0.9, 0.4, 0, true ) ).toEqual( [ 1, 0 ] );
		expect( scheme.getTileAtPoint( 0.4, 0.9, 0, true ) ).toEqual( [ 0, 1 ] );

	} );

	it( 'should correctly report the tile image uv range correctly when a levels bounds are larger.', () => {

		const scheme = new TilingScheme();
		scheme.setLevel( 0, {
			tileCountX: 2,
			tileCountY: 1,
			tileBounds: [ 0, 0, 1.25, 1.25 ],
		} );

		expect( scheme.getTileContentUVBounds( 1, 0, 0 ) ).toEqual( [ 0, 0, 0.6, 0.8 ] );

	} );

	it( 'should clamp bounds correctly.', () => {

		const scheme = new TilingScheme();
		scheme.setProjection( new ProjectionScheme() );
		scheme.setContentBounds( 0, 0, Math.PI, Math.PI / 2 );

		expect( scheme.clampToContentBounds( [ - 1, - 1, 2, 2 ], true ) ).toEqual( [ 0.5, 0.5, 1, 1 ] );
		expect( scheme.clampToContentBounds( [ - 1, - 1, 5, 5 ], false ) ).toEqual( [ 0, 0, Math.PI, Math.PI / 2 ] );

		expect( scheme.clampToBounds( [ - 1, - 1, 2, 2 ], true ) ).toEqual( [ 0, 0, 1, 1 ] );
		expect( scheme.clampToBounds( [ - 1, - 1, 5, 5 ], false ) ).toEqual( [ - 1, - 1, Math.PI, Math.PI / 2 ] );
		expect( scheme.clampToBounds( [ - 5, - 5, 5, 5 ], false ) ).toEqual( [ - Math.PI, - Math.PI / 2, Math.PI, Math.PI / 2 ] );

	} );

	it( 'should convert ranges correctly.', () => {

		const scheme = new TilingScheme();
		scheme.setProjection( new ProjectionScheme() );
		scheme.setContentBounds( 0, 0, Math.PI, Math.PI / 2 );

		expect( scheme.fromNormalizedToCartographicRange( [ 0, 0, 1, 1 ] ) ).toEqual( [ - Math.PI, - Math.PI / 2, Math.PI, Math.PI / 2 ] );
		expect( scheme.fromNormalizedToCartographicRange( [ 0.5, 0.5, 1, 1 ] ) ).toEqual( [ 0, 0, Math.PI, Math.PI / 2 ] );

		expect( scheme.fromCartographicToNormalizedRange( [ - Math.PI, - Math.PI / 2, Math.PI, Math.PI / 2 ] ) ).toEqual( [ 0, 0, 1, 1 ] );
		expect( scheme.fromCartographicToNormalizedRange( [ 0, 0, Math.PI, Math.PI / 2 ] ) ).toEqual( [ 0.5, 0.5, 1, 1 ] );

	} );

} );
