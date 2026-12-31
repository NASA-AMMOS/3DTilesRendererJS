import { MVTImageSource } from '../../src/three/plugins/images/sources/MVTImageSource.js';

// Record point centers and radii in canvas pixels, including the frame transform.
function createCanvasStub() {

	const noop = () => {};

	const points = [];
	const canvas = { width: 512, height: 512 };
	let transform;
	const ctx = {
		canvas,
		save: noop,
		restore: noop,
		setTransform: ( ...args ) => {

			transform = args;

		},
		beginPath: noop,
		rect: noop,
		clip: noop,
		clearRect: noop,
		fill: noop,
		stroke: noop,
		ellipse: ( x, y, rx, ry ) => {

			const [ a, b, c, d, e, f ] = transform;
			points.push( [ a * x + c * y + e, b * x + d * y + f, a * rx, d * ry ] );

		},
	};
	canvas.getContext = () => ctx;

	return { canvas, points };

}

function createLayer( extent, x, y ) {

	return {
		extent,
		length: 1,
		feature: () => ( {
			type: 1,
			properties: {},
			loadGeometry: () => [[ { x, y } ]],
		} ),
	};

}

describe( 'MVTImageSource', () => {

	let source;
	beforeEach( async () => {

		source = new MVTImageSource( {
			levels: 1,
			getStyle: () => ( { radius: 4 } ),
		} );
		await source.init();

	} );

	it.each( [ 512, 1024, 4096, 8192 ] )( 'should draw extent %i at the correct position and pixel radius.', extent => {

		source._contentCache.get = () => ( {
			layers: { points: createLayer( extent, extent / 2, extent / 2 ) },
		} );
		const { canvas, points } = createCanvasStub();
		const bounds = source.tiling.getTileBounds( 0, 0, 0, true, false );
		source._drawToCanvas( canvas, bounds, 0 );

		expect( points ).toEqual( [[ 256, 256, 4, 4 ]] );

	} );

	it( 'should respect different layer extents in the same tile and subsequent draws.', () => {

		const { canvas, points } = createCanvasStub();
		const bounds = source.tiling.getTileBounds( 0, 0, 0, true, false );
		source._contentCache.get = () => ( {
			layers: {
				a: createLayer( 512, 128, 256 ),
				b: createLayer( 1024, 768, 512 ),
			},
		} );
		source._drawToCanvas( canvas, bounds, 0 );

		// A following draw with the standard extent must not inherit the previous scale.
		source._contentCache.get = () => ( {
			layers: { points: createLayer( 4096, 2048, 2048 ) },
		} );
		source._drawToCanvas( canvas, bounds, 0 );

		expect( points ).toEqual( [
			[ 128, 256, 4, 4 ],
			[ 384, 256, 4, 4 ],
			[ 256, 256, 4, 4 ],
		] );

	} );

} );
