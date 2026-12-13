import { BufferAttribute, Color, ExtrudeGeometry, MathUtils, Matrix4, Path, Shape, ShapeUtils, Vector2, Vector3 } from 'three';

// values used when the style doesn't provide them, with the heights in meters
const DEFAULT_STYLE = Object.freeze( {
	height: 10,
	minHeight: 0,
	fill: '#ffffff',
	baseFill: '#ffffff',
} );

// distance in meters the walls that start at the ground extend below it, so a building placed
// at the ground height of its center doesn't float on a slope
const GROUND_BUFFER_HEIGHT = 10;

const _color = /* @__PURE__ */ new Color();
const _baseColor = /* @__PURE__ */ new Color();
const _point = [ 0, 0 ];
const _pos = /* @__PURE__ */ new Vector3();
const _invFrame = /* @__PURE__ */ new Matrix4();

// even odd test of a point against a ring's cartographic coordinates
function ringContains( ring, lat, lon ) {

	const { lat: lats, lon: lons } = ring;
	let inside = false;
	for ( let i = 0, l = lats.length, j = l - 1; i < l; j = i ++ ) {

		if (
			( lats[ i ] > lat ) !== ( lats[ j ] > lat ) &&
			lon < ( lons[ j ] - lons[ i ] ) * ( lat - lats[ i ] ) / ( lats[ j ] - lats[ i ] ) + lons[ i ]
		) {

			inside = ! inside;

		}

	}

	return inside;

}

// Clip a ring to the tile square using Sutherland-Hodgman, one edge of the square at a time.
// "axis" is the coordinate compared and "keepBelow" which side of "value" is kept.
function clipRingToEdge( ring, axis, value, keepBelow ) {

	const result = [];
	const inside = p => keepBelow ? p[ axis ] <= value : p[ axis ] >= value;
	for ( let i = 0, l = ring.length; i < l; i ++ ) {

		const curr = ring[ i ];
		const prev = ring[ ( i + l - 1 ) % l ];
		const currInside = inside( curr );
		const prevInside = inside( prev );

		if ( currInside !== prevInside ) {

			// intersection with the edge, snapped exactly onto it
			const t = ( value - prev[ axis ] ) / ( curr[ axis ] - prev[ axis ] );
			const point = {
				x: prev.x + ( curr.x - prev.x ) * t,
				y: prev.y + ( curr.y - prev.y ) * t,
			};
			point[ axis ] = value;
			result.push( point );

		}

		if ( currInside ) {

			result.push( curr );

		}

	}

	return result;

}

function clipRingToTile( ring, extent ) {

	ring = clipRingToEdge( ring, 'x', 0, false );
	ring = clipRingToEdge( ring, 'x', extent, true );
	ring = clipRingToEdge( ring, 'y', 0, false );
	ring = clipRingToEdge( ring, 'y', extent, true );
	return ring;

}

// Footprint polygon parsed from an MVT feature and clipped to its tile, with the exterior ring
// first and holes after
export class PolygonAnnotation {

	constructor() {

		this.id = '';
		this.layer = '';
		this.properties = {};
		this.lodLevel = 0;
		this.tileKey = '';

		// per ring: cartographic coordinates in radians and 2d points in the local frame
		this.rings = [];

		// exterior ring centroid and the local frame at it on the surface in tiles.group space
		this.lat = 0;
		this.lon = 0;
		this.frame = new Matrix4();

		// cartographic bounds of the exterior ring as [ minLon, minLat, maxLon, maxLat ]
		this.bounds = [ Infinity, Infinity, - Infinity, - Infinity ];

		// extruded building geometry in the local frame and the height it's extruded to
		this.geometry = null;
		this.height = 0;

		// height of the ground at the center above the frame, found during settling, and the height
		// the building was placed at, which the pieces of a building split across tiles share
		this.baseHeight = 0;
		this.placedBaseHeight = 0;

		this.enabled = true;
		this.ready = false;

		// whether the building is shown, which is only while its tile is the one covering the area
		this.displayed = false;

		// set when settling changes the base height so the renderer refreshes its transform
		this.needsUpdate = false;

	}

	// Generate the extruded geometry with the given style. The vertices are colored so the walls
	// fade from the base color at the ground to the fill color at the top.
	generateGeometry( style ) {

		this.geometry?.dispose();

		const { rings } = this;
		const height = style?.height ?? DEFAULT_STYLE.height;
		const minHeight = style?.minHeight ?? DEFAULT_STYLE.minHeight;
		const topColor = _color.set( style?.fill ?? DEFAULT_STYLE.fill );
		const baseColor = _baseColor.set( style?.baseFill ?? DEFAULT_STYLE.baseFill );

		// a building that starts above the ground starts part of the way through the fade
		if ( minHeight > 0 && height > 0 ) {

			baseColor.lerp( topColor, Math.min( minHeight / height, 1 ) );

		}

		const shape = new Shape( rings[ 0 ].points );
		for ( let i = 1, l = rings.length; i < l; i ++ ) {

			shape.holes.push( new Path( rings[ i ].points ) );

		}

		const bottom = minHeight > 0 ? minHeight : - GROUND_BUFFER_HEIGHT;
		const geometry = new ExtrudeGeometry( shape, { depth: height - bottom, bevelEnabled: false } );
		geometry.deleteAttribute( 'uv' );

		const position = geometry.attributes.position;
		const color = new Float32Array( position.count * 3 );
		for ( let i = 0, l = position.count; i < l; i ++ ) {

			const vertexColor = position.getZ( i ) === 0 ? baseColor : topColor;
			vertexColor.toArray( color, i * 3 );

		}

		geometry.setAttribute( 'color', new BufferAttribute( color, 3 ) );
		geometry.translate( 0, 0, bottom );

		this.geometry = geometry;
		this.height = height;

	}

	// whether the cartographic point lies inside the exterior ring and outside the holes
	containsPoint( lat, lon ) {

		const { rings, bounds } = this;
		if ( lon < bounds[ 0 ] || lat < bounds[ 1 ] || lon > bounds[ 2 ] || lat > bounds[ 3 ] ) {

			return false;

		}

		if ( ! ringContains( rings[ 0 ], lat, lon ) ) {

			return false;

		}

		// a point inside a hole is outside the polygon
		for ( let i = 1, l = rings.length; i < l; i ++ ) {

			if ( ringContains( rings[ i ], lat, lon ) ) {

				return false;

			}

		}

		return true;

	}

}

// Parse a single polygon feature into one annotation per polygon, clipped to the tile. The first
// ring's winding marks the exterior rings, matching vector-tile-js "classifyRings".
export function parsePolygonFeature( feature, layerName, level, tileBounds, tiling, surface, target = [] ) {

	const [ tMinX, tMinY, tMaxX, tMaxY ] = tileBounds;
	const { flipY, projection } = tiling;
	const extent = feature.extent;
	const id = `${ layerName }:${ feature.id }`;
	const start = target.length;

	let exteriorSign = 0;
	let annotation = null;
	for ( let ring of feature.loadGeometry() ) {

		// the sign of the area gives the winding
		const area = ShapeUtils.area( ring );
		if ( area === 0 ) {

			continue;

		}

		if ( exteriorSign === 0 ) {

			exteriorSign = Math.sign( area );

		}

		const isExterior = Math.sign( area ) === exteriorSign;

		// drop the repeated closing point and the parts outside the tile
		const first = ring[ 0 ];
		const last = ring[ ring.length - 1 ];
		if ( first.x === last.x && first.y === last.y ) {

			ring = ring.slice( 0, - 1 );

		}

		ring = clipRingToTile( ring, extent );
		if ( ring.length < 3 ) {

			if ( isExterior ) {

				annotation = null;

			}

			continue;

		}

		if ( isExterior ) {

			annotation = new PolygonAnnotation();
			annotation.id = id;
			annotation.layer = layerName;
			annotation.properties = feature.properties;
			annotation.lodLevel = level;
			target.push( annotation );

		} else if ( annotation === null ) {

			continue;

		}

		const lat = [];
		const lon = [];
		for ( let i = 0, l = ring.length; i < l; i ++ ) {

			const u = MathUtils.lerp( tMinX, tMaxX, ring[ i ].x / extent );
			const vf = ring[ i ].y / extent;
			const v = flipY
				? MathUtils.lerp( tMaxY, tMinY, vf )
				: MathUtils.lerp( tMinY, tMaxY, vf );

			projection.fromNormalizedToCartographic( u, v, _point );
			lon.push( _point[ 0 ] );
			lat.push( _point[ 1 ] );

		}

		annotation.rings.push( { lat, lon, points: [] } );

	}

	// build the local frame at each exterior centroid and project the rings into it
	for ( let i = start, l = target.length; i < l; i ++ ) {

		const annotation = target[ i ];
		const { rings, frame, bounds } = annotation;
		const { lat, lon } = rings[ 0 ];

		let centerLat = 0;
		let centerLon = 0;
		for ( let j = 0, n = lat.length; j < n; j ++ ) {

			centerLat += lat[ j ] / n;
			centerLon += lon[ j ] / n;
			bounds[ 0 ] = Math.min( bounds[ 0 ], lon[ j ] );
			bounds[ 1 ] = Math.min( bounds[ 1 ], lat[ j ] );
			bounds[ 2 ] = Math.max( bounds[ 2 ], lon[ j ] );
			bounds[ 3 ] = Math.max( bounds[ 3 ], lat[ j ] );

		}

		annotation.lat = centerLat;
		annotation.lon = centerLon;
		surface.getEastNorthUpFrame( centerLat, centerLon, 0, frame );
		_invFrame.copy( frame ).invert();

		for ( const ring of rings ) {

			for ( let j = 0, n = ring.lat.length; j < n; j ++ ) {

				surface.getCartographicToPosition( ring.lat[ j ], ring.lon[ j ], 0, _pos ).applyMatrix4( _invFrame );
				ring.points.push( new Vector2( _pos.x, _pos.y ) );

			}

		}

	}

	return target;

}
