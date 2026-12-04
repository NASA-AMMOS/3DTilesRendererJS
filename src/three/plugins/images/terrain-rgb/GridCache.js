import { MathUtils, DataTexture, RedFormat, FloatType, LinearFilter } from 'three';
import { DataCache } from '3d-tiles-renderer/core';

// draws the image, decodes each pixel to meters, and returns a single-channel float DataTexture.
// The grid is padded with a one texel border, initialized by duplicating the edge texels, that is
// filled from neighboring tiles as they load so seams sample identical values on both sides.
function readImageData( image, canvas, decode ) {

	const { width, height } = image;
	canvas.width = width;
	canvas.height = height;

	const ctx = canvas.getContext( '2d', { willReadFrequently: true } );
	ctx.drawImage( image, 0, 0 );

	const { data } = ctx.getImageData( 0, 0, width, height );
	ctx.clearRect( 0, 0, width, height );

	// decode into the interior of the padded grid
	const pw = width + 2;
	const ph = height + 2;
	const elevations = new Float32Array( pw * ph );
	for ( let y = 0; y < height; y ++ ) {

		for ( let x = 0; x < width; x ++ ) {

			const i = 4 * ( y * width + x );
			elevations[ ( y + 1 ) * pw + x + 1 ] = decode( data[ i ], data[ i + 1 ], data[ i + 2 ] );

		}

	}

	// duplicate the edge texels into the border
	for ( let x = 0; x < pw; x ++ ) {

		const xi = MathUtils.clamp( x, 1, pw - 2 );
		elevations[ x ] = elevations[ pw + xi ];
		elevations[ ( ph - 1 ) * pw + x ] = elevations[ ( ph - 2 ) * pw + xi ];

	}

	for ( let y = 1; y < ph - 1; y ++ ) {

		elevations[ y * pw ] = elevations[ y * pw + 1 ];
		elevations[ y * pw + pw - 1 ] = elevations[ y * pw + pw - 2 ];

	}

	const texture = new DataTexture( elevations, pw, ph, RedFormat, FloatType );
	texture.minFilter = LinearFilter;
	texture.magFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;

}

// copies the edge texels of the "src" grid into the border texels of the "dst" grid that face the
// neighbor at tile offset ( dx, dy ), where positive y steps north to match the grid row order
function fillBorder( dst, src, dx, dy ) {

	const { data, width, height } = dst.image;
	const srcData = src.image.data;
	const w = width - 2;
	const h = height - 2;

	// the border texel range facing the neighbor: a single column or row for horizontal or
	// vertical neighbors, and the interior span along the shared edge
	let minX = 1;
	let maxX = width - 2;
	if ( dx === - 1 ) {

		minX = 0;
		maxX = 0;

	} else if ( dx === 1 ) {

		minX = width - 1;
		maxX = width - 1;

	}

	let minY = 1;
	let maxY = height - 2;
	if ( dy === - 1 ) {

		minY = 0;
		maxY = 0;

	} else if ( dy === 1 ) {

		minY = height - 1;
		maxY = height - 1;

	}

	for ( let y = minY; y <= maxY; y ++ ) {

		for ( let x = minX; x <= maxX; x ++ ) {

			data[ y * width + x ] = srcData[ ( y - dy * h ) * width + ( x - dx * w ) ];

		}

	}

	dst.needsUpdate = true;

}

// ref counted cache of decoded elevation grids shared by the tiles reading subviews of each texture
export class GridCache extends DataCache {

	constructor( plugin ) {

		super();

		this.plugin = plugin;
		this.canvas = new OffscreenCanvas( 1, 1 );

	}

	async fetchItem( [ x, y, level ], signal ) {

		const { plugin } = this;
		const fetched = await plugin._source.fetchItem( [ x, y, level ], signal );
		const grid = readImageData( fetched.image, this.canvas, ( r, g, b ) => plugin.decodeElevation( r, g, b ) );
		plugin._source.disposeItem( fetched );

		this.stitchNeighbors( grid, x, y, level );
		return grid;

	}

	disposeItem( grid ) {

		if ( grid ) {

			grid.dispose();

		}

	}

	// exchanges edge texels with the loaded neighbor grids so both sides of a seam sample identical
	// values. The meshes need no updates since displacement reads the textures directly.
	stitchNeighbors( grid, x, y, level ) {

		const tiling = this.plugin._source.tiling;
		const { tileCountX } = tiling.getLevel( level );

		// grid rows run south to north, so the tile y step is flipped when the tiling is
		const yDir = tiling.flipY ? - 1 : 1;

		for ( let dx = - 1; dx <= 1; dx ++ ) {

			for ( let dy = - 1; dy <= 1; dy ++ ) {

				if ( dx === 0 && dy === 0 ) {

					continue;

				}

				// wrap the neighbor x so seams close across the antimeridian
				const nx = ( x + dx + tileCountX ) % tileCountX;
				const ny = y + dy * yDir;
				const neighbor = this.get( nx, ny, level );
				if ( neighbor && ! ( neighbor instanceof Promise ) ) {

					fillBorder( grid, neighbor, dx, dy );
					fillBorder( neighbor, grid, - dx, - dy );

				}

			}

		}

	}

}
