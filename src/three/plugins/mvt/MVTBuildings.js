/** @import { Material } from 'three' */
/** @import { PolygonAnnotation } from './annotations/PolygonAnnotation.js' */
import { BatchedMesh, BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, MeshStandardMaterial, ShapeUtils, Vector3 } from 'three';
import { ColorManager } from './debug/ColorManager.js';

/**
 * @typedef {Object} MVTBuildingStyle
 * @property {number} [height=10] Height in meters the building is extruded to.
 * @property {number} [minHeight=0] Height in meters the building is extruded from.
 * @property {string} [fill] CSS color of the building. Defaults to the material color.
 * @property {string} [baseFill] CSS color of the walls at the ground, which fade to `fill` at the top of the building. Defaults to a darker shade of `fill`.
 * @property {boolean} [visible=true] Whether the building is displayed.
 */

/**
 * @callback MVTBuildingStyleCallback
 * @param {string} layer The MVT layer name the feature belongs to.
 * @param {Object} properties The feature's property map.
 * @returns {MVTBuildingStyle|null} Style to apply, or `null` to use defaults.
 */

const ColorMode = {
	NONE: 0,
	ID: 1,
	LEVEL: 2,
	TILE: 3,
};

const _pos = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _matrix = /* @__PURE__ */ new Matrix4();
const _color = /* @__PURE__ */ new Color();
const _baseColor = /* @__PURE__ */ new Color();

// extrusion heights in meters used when the style doesn't provide them
const DEFAULT_HEIGHT = 10;
const DEFAULT_MIN_HEIGHT = 0;

// brightness of the wall color at the ground relative to the fill color, used when the style
// doesn't provide a base color
const DEFAULT_BASE_FILL_SCALE = 0.85;

// distance in meters the walls that start at the ground extend below it, so a building placed
// at the ground height of its center doesn't float on a slope
const GROUND_BUFFER_HEIGHT = 10;

// Indexed extrusion of the footprint rings between the two heights, with flat shaded walls, a
// roof, and an underside when it starts above the ground. The rings hold 2d points in the
// annotation's local frame, and walls along the tile boundary are skipped so the pieces of a
// clipped building join without a seam. The vertices are colored so the walls fade from
// "baseColor" at the bottom to "topColor" at the top.
function extrudeRings( rings, minHeight, height, topColor, baseColor ) {

	const contour = rings[ 0 ].points;
	const holes = [];
	for ( let i = 1, l = rings.length; i < l; i ++ ) {

		holes.push( rings[ i ].points );

	}

	const faces = ShapeUtils.triangulateShape( contour, holes );
	const position = [];
	const normal = [];
	const color = [];
	const index = [];

	// wall normals point away from the solid, so the exterior winding sets their side
	const flip = ShapeUtils.isClockWise( contour );
	const wallBottom = minHeight > 0 ? minHeight : - GROUND_BUFFER_HEIGHT;
	for ( const { points, boundary } of rings ) {

		for ( let i = 0, l = points.length; i < l; i ++ ) {

			if ( boundary[ i ] ) {

				continue;

			}

			const p0 = points[ i ];
			const p1 = points[ ( i + 1 ) % l ];
			const dx = p1.x - p0.x;
			const dy = p1.y - p0.y;
			const len = Math.sqrt( dx * dx + dy * dy ) || 1;
			const nx = ( flip ? - dy : dy ) / len;
			const ny = ( flip ? dx : - dx ) / len;

			const v = position.length / 3;
			position.push(
				p0.x, p0.y, wallBottom,
				p1.x, p1.y, wallBottom,
				p1.x, p1.y, height,
				p0.x, p0.y, height,
			);
			normal.push( nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0 );
			addColor( baseColor, 2 );
			addColor( topColor, 2 );

			if ( flip ) {

				index.push( v, v + 2, v + 1, v, v + 3, v + 2 );

			} else {

				index.push( v, v + 1, v + 2, v, v + 2, v + 3 );

			}

		}

	}

	// the roof, and an underside when the extrusion starts above the ground
	addCap( height, 1, topColor );
	if ( minHeight > 0 ) {

		addCap( minHeight, - 1, baseColor );

	}

	function addColor( vertexColor, count ) {

		for ( let i = 0; i < count; i ++ ) {

			color.push( vertexColor.r, vertexColor.g, vertexColor.b );

		}

	}

	function addCap( z, normalZ, capColor ) {

		const capStart = position.length / 3;
		for ( const { points } of rings ) {

			for ( let i = 0, l = points.length; i < l; i ++ ) {

				position.push( points[ i ].x, points[ i ].y, z );
				normal.push( 0, 0, normalZ );
				addColor( capColor, 1 );

			}

		}

		// the triangulation indexes the contour and holes consecutively, matching the cap layout
		for ( const [ a, b, c ] of faces ) {

			const ax = position[ ( capStart + a ) * 3 ];
			const ay = position[ ( capStart + a ) * 3 + 1 ];
			const bx = position[ ( capStart + b ) * 3 ];
			const by = position[ ( capStart + b ) * 3 + 1 ];
			const cx = position[ ( capStart + c ) * 3 ];
			const cy = position[ ( capStart + c ) * 3 + 1 ];

			// wind the triangles counter clockwise to face up and clockwise to face down
			const counterClockwise = ( bx - ax ) * ( cy - ay ) - ( by - ay ) * ( cx - ax ) > 0;
			if ( counterClockwise === ( normalZ > 0 ) ) {

				index.push( capStart + a, capStart + b, capStart + c );

			} else {

				index.push( capStart + a, capStart + c, capStart + b );

			}

		}

	}

	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new Float32BufferAttribute( position, 3 ) );
	geometry.setAttribute( 'normal', new Float32BufferAttribute( normal, 3 ) );
	geometry.setAttribute( 'color', new Float32BufferAttribute( color, 3 ) );
	geometry.setIndex( index );
	return geometry;

}

/**
 * Manages the extruded building meshes for polygon annotations, one `BatchedMesh` per vector
 * tile under `group` with an instance per polygon. Each mesh lists its annotations by instance
 * id in `userData.annotations` so raycast hits can be traced back to the feature.
 */
export class MVTBuildings {

	/**
	 * The color modes assignable to `colorMode`.
	 * @type {Object}
	 */
	get ColorMode() {

		return ColorMode;

	}

	/**
	 * Debug coloring of the buildings; one of `ColorMode`.
	 * @type {number}
	 * @default ColorMode.NONE
	 */
	get colorMode() {

		return this._colorMode;

	}

	set colorMode( value ) {

		if ( value !== this._colorMode ) {

			this._colorMode = value;
			this._instanceIds.forEach( ( instanceId, item ) => this._applyColor( item ) );

		}

	}

	/**
	 * @param {Object} [options]
	 * @param {MVTBuildingStyleCallback} [options.getStyle] - Per-feature style callback.
	 * @param {Material} [options.material] - Material shared by every building.
	 */
	constructor( options = {} ) {

		const {
			getStyle = () => null,
			material = new MeshStandardMaterial(),
		} = options;

		/**
		 * Group holding the building meshes.
		 * @type {Group}
		 */
		this.group = new Group();

		this.getStyle = getStyle;

		/**
		 * Material shared by every building.
		 * @type {Material}
		 */
		this.material = material;

		this._colorMode = ColorMode.NONE;

		// Map<tile key, BatchedMesh> and Map<annotation, instance id in its tile's mesh>
		this._batches = new Map();
		this._instanceIds = new Map();

		// copy of the material that draws the vertex colors
		this._vertexColorMaterial = null;

		// Map<id, Set<annotation>> of the pieces of a building cut by tile boundaries, which share
		// the lowest base height among them so they meet at the boundary. Polygons that lie
		// entirely within a tile are placed on their own.
		this._itemsById = new Map();

		// The cartographic bounds of the tiles whose buildings were added, removed, displayed, or
		// moved by the last update, as [ minLon, minLat, maxLon, maxLat ].
		this.changedBounds = new Set();

	}

	// whether a building has settled to a height it hasn't been placed at yet
	get hasPendingWork() {

		for ( const item of this._instanceIds.keys() ) {

			if ( item.needsUpdate ) {

				return true;

			}

		}

		return false;

	}

	// Returns the height of the roof of the highest displayed building covering the point, or null
	// if there is none.
	getRoofHeightAt( lat, lon ) {

		let result = null;
		this._batches.forEach( batch => {

			const { bounds, annotations } = batch.userData;
			if ( lon < bounds[ 0 ] || lat < bounds[ 1 ] || lon > bounds[ 2 ] || lat > bounds[ 3 ] ) {

				return;

			}

			for ( let i = 0, l = annotations.length; i < l; i ++ ) {

				const item = annotations[ i ];
				if ( item.ready && item.containsPoint( lat, lon ) ) {

					const style = this.getStyle( item.layer, item.properties );
					let height = DEFAULT_HEIGHT;
					if ( style ) {

						height = style.height ?? height;

					}

					const roofHeight = item.placedBaseHeight + height;
					if ( result === null || roofHeight > result ) {

						result = roofHeight;

					}

				}

			}

		} );

		return result;

	}

	/**
	 * Updates the meshes from the polygons whose visibility changed and applies any settled
	 * frames. Call once per frame.
	 * @param {Iterable<PolygonAnnotation>} added - Polygons that became visible.
	 * @param {Iterable<PolygonAnnotation>} removed - Polygons that became hidden.
	 * @returns {void}
	 */
	update( added, removed ) {

		const { _batches, _instanceIds, _itemsById, changedBounds, group } = this;
		const changedIds = new Set();
		changedBounds.clear();

		_instanceIds.forEach( ( instanceId, item ) => {

			if ( item.needsUpdate ) {

				// a building is displayed once it has settled, since it starts below the terrain
				item.needsUpdate = false;

				const batch = _batches.get( item.tileKey );
				batch.setVisibleAt( instanceId, item.ready );
				changedBounds.add( batch.userData.bounds );
				if ( item.onBoundary ) {

					changedIds.add( item.id );

				} else {

					this._placeInstance( item, item.baseHeight );

				}

			}

		} );

		// the polygons of a tile are added and removed together, so its mesh is removed whole
		for ( const item of removed ) {

			const batch = _batches.get( item.tileKey );
			if ( batch ) {

				group.remove( batch );
				batch.dispose();
				_batches.delete( item.tileKey );
				changedBounds.add( batch.userData.bounds );

			}

			_instanceIds.delete( item );

			if ( item.onBoundary ) {

				const pieces = _itemsById.get( item.id );
				pieces.delete( item );
				if ( pieces.size === 0 ) {

					_itemsById.delete( item.id );

				}

				changedIds.add( item.id );

			}

		}

		// collect the geometry of the added polygons per tile so each tile's mesh can be sized
		const geometriesByTile = new Map();
		for ( const item of added ) {

			if ( ! geometriesByTile.has( item.tileKey ) ) {

				geometriesByTile.set( item.tileKey, new Map() );

			}

			geometriesByTile.get( item.tileKey ).set( item, item.geometry );

		}

		geometriesByTile.forEach( ( geometries, tileKey ) => {

			let vertexCount = 0;
			let indexCount = 0;
			let origin = null;
			const bounds = [ Infinity, Infinity, - Infinity, - Infinity ];
			geometries.forEach( ( geometry, item ) => {

				vertexCount += geometry.attributes.position.count;
				indexCount += geometry.index.count;
				origin = origin || item.frame;
				bounds[ 0 ] = Math.min( bounds[ 0 ], item.bounds[ 0 ] );
				bounds[ 1 ] = Math.min( bounds[ 1 ], item.bounds[ 1 ] );
				bounds[ 2 ] = Math.max( bounds[ 2 ], item.bounds[ 2 ] );
				bounds[ 3 ] = Math.max( bounds[ 3 ], item.bounds[ 3 ] );

			} );

			// The mesh sits at the frame of one of its buildings and the instances are placed
			// relative to it, since the instance matrices are stored as 32 bit floats.
			const batch = new BatchedMesh( geometries.size, vertexCount, indexCount, this._getVertexColorMaterial() );
			batch.sortObjects = false;
			batch.matrixAutoUpdate = false;
			batch.matrix.copy( origin );
			batch.userData.matrixInverse = new Matrix4().copy( origin ).invert();
			batch.userData.annotations = [];
			batch.userData.bounds = bounds;
			changedBounds.add( bounds );
			group.add( batch );
			batch.updateMatrixWorld( true );
			_batches.set( tileKey, batch );

			geometries.forEach( ( geometry, item ) => {

				const instanceId = batch.addInstance( batch.addGeometry( geometry ) );
				batch.userData.annotations[ instanceId ] = item;
				batch.setVisibleAt( instanceId, item.ready );
				_instanceIds.set( item, instanceId );
				item.needsUpdate = false;

				this._applyColor( item );
				this._placeInstance( item, item.baseHeight );

				if ( item.onBoundary ) {

					if ( ! _itemsById.has( item.id ) ) {

						_itemsById.set( item.id, new Set() );

					}

					_itemsById.get( item.id ).add( item );
					changedIds.add( item.id );

				}

			} );

		} );

		changedIds.forEach( id => this._updatePieces( id ) );

	}

	/**
	 * Generates the geometry of the polygon with the given style, which is displayed once the
	 * polygon is added.
	 * @param {PolygonAnnotation} item
	 * @param {MVTBuildingStyle|null} style
	 * @returns {void}
	 */
	generateGeometry( item, style ) {

		let height = DEFAULT_HEIGHT;
		let minHeight = DEFAULT_MIN_HEIGHT;
		let fill;
		let baseFill;
		if ( style ) {

			height = style.height ?? height;
			minHeight = style.minHeight ?? minHeight;
			fill = style.fill;
			baseFill = style.baseFill;

		}

		const topColor = _color.copy( this.material.color );
		if ( fill !== undefined ) {

			topColor.set( fill );

		}

		// the base color defaults to a darker shade of the fill color, scaled in sRGB
		const baseColor = _baseColor;
		if ( baseFill !== undefined ) {

			baseColor.set( baseFill );

		} else {

			baseColor.copy( topColor ).convertLinearToSRGB().multiplyScalar( DEFAULT_BASE_FILL_SCALE ).convertSRGBToLinear();

		}

		// The base color is at the ground and fades to the fill color at the top, so a building
		// that starts above the ground starts part of the way through the fade.
		if ( minHeight > 0 && height > 0 ) {

			baseColor.lerp( topColor, Math.min( minHeight / height, 1 ) );

		}

		item.geometry = extrudeRings( item.rings, minHeight, height, topColor, baseColor );

	}

	/**
	 * Disposes every mesh and the materials.
	 * @returns {void}
	 */
	dispose() {

		this._batches.forEach( batch => {

			this.group.remove( batch );
			batch.dispose();

		} );
		this._batches.clear();
		this._instanceIds.clear();

		if ( this._vertexColorMaterial !== null ) {

			this._vertexColorMaterial.dispose();
			this._vertexColorMaterial = null;

		}

		this.material.dispose();
		this._itemsById.clear();

	}

	// Place the pieces of a building that meet at a tile boundary at the lowest base height among
	// them. Pieces are linked through shared boundary vertices so the separate parts of a
	// multipolygon are placed independently.
	_updatePieces( id ) {

		const pieces = this._itemsById.get( id );
		if ( ! pieces ) {

			return;

		}

		// merge the pieces sharing a boundary vertex into groups
		const groups = new Set();
		const groupByKey = new Map();
		pieces.forEach( item => {

			const group = new Set( [ item ] );
			for ( const key of item.boundaryKeys ) {

				const other = groupByKey.get( key );
				if ( other && other !== group ) {

					other.forEach( member => group.add( member ) );
					groups.delete( other );

				}

			}

			groups.add( group );
			group.forEach( member => member.boundaryKeys.forEach( key => groupByKey.set( key, group ) ) );

		} );

		for ( const group of groups ) {

			// pieces that haven't settled yet take the height of the ones that have rather than
			// pulling them down to the bare surface
			let baseHeight = Infinity;
			group.forEach( item => {

				if ( item.ready ) {

					baseHeight = Math.min( baseHeight, item.baseHeight );

				}

			} );

			if ( baseHeight === Infinity ) {

				baseHeight = 0;

			}

			group.forEach( item => this._placeInstance( item, baseHeight ) );

		}

	}

	// the building sits at the surface frame raised to the base height
	_placeInstance( item, baseHeight ) {

		const batch = this._batches.get( item.tileKey );
		if ( item.placedBaseHeight !== baseHeight ) {

			item.placedBaseHeight = baseHeight;
			this.changedBounds.add( batch.userData.bounds );

		}

		_up.setFromMatrixColumn( item.frame, 2 );
		_pos.setFromMatrixPosition( item.frame ).addScaledVector( _up, baseHeight );
		_matrix.copy( item.frame ).setPosition( _pos ).premultiply( batch.userData.matrixInverse );
		batch.setMatrixAt( this._instanceIds.get( item ), _matrix );

		// the bounds are computed again from the moved instances when they're next needed
		batch.boundingBox = null;
		batch.boundingSphere = null;

	}

	// the debug color modes tint the building, which is otherwise colored by its vertex colors
	_applyColor( item ) {

		switch ( this._colorMode ) {

			case ColorMode.ID:
				ColorManager.getColor( item.id, _color );
				break;

			case ColorMode.LEVEL:
				ColorManager.getColor( item.lodLevel, _color );
				break;

			case ColorMode.TILE:
				ColorManager.getColor( item.tileKey, _color );
				break;

			default:
				_color.set( 0xffffff );

		}

		this._batches.get( item.tileKey ).setColorAt( this._instanceIds.get( item ), _color );

	}

	// copy of the material that draws the vertex colors, which hold the style's colors
	_getVertexColorMaterial() {

		if ( this._vertexColorMaterial === null ) {

			this._vertexColorMaterial = this.material.clone();
			this._vertexColorMaterial.vertexColors = true;
			this._vertexColorMaterial.color.set( 0xffffff );

		}

		return this._vertexColorMaterial;

	}

}
