/** @import { Material } from 'three' */
/** @import { PolygonAnnotation } from './annotations/PolygonAnnotation.js' */
/** @import { MVTGetStyleCallback } from '../images/MVTOverlay.js' */
import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShapeUtils, Vector3 } from 'three';
import { ColorManager } from './debug/ColorManager.js';

const ColorMode = {
	NONE: 0,
	ID: 1,
	LEVEL: 2,
	TILE: 3,
};

const _pos = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _color = /* @__PURE__ */ new Color();
const _baseColor = /* @__PURE__ */ new Color();

// extrusion heights in meters used when the style doesn't provide them
const DEFAULT_HEIGHT = 10;
const DEFAULT_MIN_HEIGHT = 0;

// Indexed extrusion of the footprint rings between the two heights, with flat shaded walls, a
// roof, and an underside when it starts above the ground. The rings hold 2d points in the
// annotation's local frame, and walls along the tile boundary are skipped so the pieces of a
// clipped building join without a seam. When the colors are given the vertices are colored so
// the walls fade from "baseColor" at the bottom to "topColor" at the top.
function extrudeRings( rings, minHeight, height, topColor = null, baseColor = null ) {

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
				p0.x, p0.y, minHeight,
				p1.x, p1.y, minHeight,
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

		if ( vertexColor !== null ) {

			for ( let i = 0; i < count; i ++ ) {

				color.push( vertexColor.r, vertexColor.g, vertexColor.b );

			}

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
	if ( color.length > 0 ) {

		geometry.setAttribute( 'color', new Float32BufferAttribute( color, 3 ) );

	}

	geometry.setIndex( index );
	return geometry;

}

/**
 * Manages the extruded building meshes for polygon annotations, one mesh per polygon under
 * `group`. Each mesh carries its annotation in `userData.annotation` so raycast hits can be
 * traced back to the feature.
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
			this._meshes.forEach( ( mesh, item ) => this._applyColor( mesh, item ) );

		}

	}

	/**
	 * @param {Object} [options]
	 * @param {MVTGetStyleCallback} [options.getStyle] - Per-feature style callback. The `height`,
	 * `minHeight`, `fill` and `baseFill` fields are used.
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

		// Map<annotation, Mesh>
		this._meshes = new Map();

		// Map<hex, Material> tinted copies of the material used by the fill colors and debug color modes
		this._coloredMaterials = new Map();

		// copy of the material used by the buildings colored per vertex
		this._vertexColorMaterial = null;

		// Map<id, Set<annotation>> of the pieces of a building cut by tile boundaries, which share
		// the lowest base height among them so they meet at the boundary. Polygons that lie
		// entirely within a tile are placed on their own.
		this._itemsById = new Map();

	}

	/**
	 * Updates the meshes from the polygons whose visibility changed and applies any settled
	 * frames. Call once per frame.
	 * @param {Iterable<PolygonAnnotation>} added - Polygons that became visible.
	 * @param {Iterable<PolygonAnnotation>} removed - Polygons that became hidden.
	 * @returns {void}
	 */
	update( added, removed ) {

		const { _meshes, _itemsById, group, getStyle, material } = this;
		const changedIds = new Set();

		_meshes.forEach( ( mesh, item ) => {

			if ( item.needsUpdate ) {

				item.needsUpdate = false;
				if ( item.onBoundary ) {

					changedIds.add( item.id );

				} else {

					this._placeMesh( mesh, item, item.baseHeight );

				}

			}

		} );

		for ( const item of removed ) {

			const mesh = _meshes.get( item );
			group.remove( mesh );
			mesh.geometry.dispose();
			_meshes.delete( item );

			if ( item.onBoundary ) {

				const pieces = _itemsById.get( item.id );
				pieces.delete( item );
				if ( pieces.size === 0 ) {

					_itemsById.delete( item.id );

				}

				changedIds.add( item.id );

			}

		}

		for ( const item of added ) {

			const style = getStyle( item.layer, item.properties );
			let height = DEFAULT_HEIGHT;
			let minHeight = DEFAULT_MIN_HEIGHT;
			let topColor = null;
			let baseColor = null;
			if ( style ) {

				height = style.height ?? height;
				minHeight = style.minHeight ?? minHeight;

				// Buildings with a base color are colored per vertex. The base color is at the ground
				// and fades to the fill color at the top, so a building that starts above the ground
				// starts part of the way through the fade.
				if ( style.baseFill !== undefined ) {

					topColor = _color.copy( material.color );
					if ( style.fill !== undefined ) {

						topColor.set( style.fill );

					}

					baseColor = _baseColor.set( style.baseFill );
					if ( minHeight > 0 && height > 0 ) {

						baseColor.lerp( topColor, Math.min( minHeight / height, 1 ) );

					}

				}

			}

			const geometry = extrudeRings( item.rings, minHeight, height, topColor, baseColor );
			const mesh = new Mesh( geometry, material );
			mesh.matrixAutoUpdate = false;
			mesh.userData.annotation = item;
			item.needsUpdate = false;

			this._applyColor( mesh, item );

			group.add( mesh );
			this._placeMesh( mesh, item, item.baseHeight );
			_meshes.set( item, mesh );

			if ( item.onBoundary ) {

				if ( ! _itemsById.has( item.id ) ) {

					_itemsById.set( item.id, new Set() );

				}

				_itemsById.get( item.id ).add( item );
				changedIds.add( item.id );

			}

		}

		changedIds.forEach( id => this._updatePieces( id ) );

	}

	/**
	 * Disposes every mesh and the materials.
	 * @returns {void}
	 */
	dispose() {

		this._meshes.forEach( mesh => {

			this.group.remove( mesh );
			mesh.geometry.dispose();

		} );
		this._meshes.clear();

		this._coloredMaterials.forEach( material => material.dispose() );
		this._coloredMaterials.clear();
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

			group.forEach( item => this._placeMesh( this._meshes.get( item ), item, baseHeight ) );

		}

	}

	// the mesh sits at the surface frame raised to the base height
	_placeMesh( mesh, item, baseHeight ) {

		_up.setFromMatrixColumn( item.frame, 2 );
		_pos.setFromMatrixPosition( item.frame ).addScaledVector( _up, baseHeight );
		mesh.matrix.copy( item.frame ).setPosition( _pos );
		mesh.updateMatrixWorld( true );

	}

	_applyColor( mesh, item ) {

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

			default: {

				// the vertex colors when the building has them, otherwise the style's fill color, or
				// the shared material when it has none
				const style = this.getStyle( item.layer, item.properties );
				if ( mesh.geometry.hasAttribute( 'color' ) ) {

					if ( this._vertexColorMaterial === null ) {

						this._vertexColorMaterial = this.material.clone();
						this._vertexColorMaterial.vertexColors = true;
						this._vertexColorMaterial.color.set( 0xffffff );

					}

					mesh.material = this._vertexColorMaterial;
					return;

				}

				if ( ! style || style.fill === undefined ) {

					mesh.material = this.material;
					return;

				}

				_color.set( style.fill );

			}

		}

		const { _coloredMaterials } = this;
		const hex = _color.getHex();
		if ( ! _coloredMaterials.has( hex ) ) {

			const material = this.material.clone();
			material.color.setHex( hex );
			_coloredMaterials.set( hex, material );

		}

		mesh.material = _coloredMaterials.get( hex );

	}

}
