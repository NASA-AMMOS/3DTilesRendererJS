/** @import { Material } from 'three' */
/** @import { PolygonAnnotation } from './annotations/PolygonAnnotation.js' */
import { BatchedMesh, Color, Group, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { ColorManager } from './debug/ColorManager.js';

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
	 * @param {Material} [options.material] - Material shared by every building, which must use vertex colors.
	 */
	constructor( options = {} ) {

		const {
			material = new MeshStandardMaterial( { vertexColors: true } ),
		} = options;

		/**
		 * Group holding the building meshes.
		 * @type {Group}
		 */
		this.group = new Group();

		/**
		 * Material shared by every building.
		 * @type {Material}
		 */
		this.material = material;

		// the registered polygons, and whether the displayed meshes must be rebuilt since the
		// geometry was generated again
		this.polygons = new Set();
		this.needsUpdate = false;

		this._colorMode = ColorMode.NONE;

		// Map<tile key, BatchedMesh> and Map<annotation, instance id in its tile's mesh>
		this._batches = new Map();
		this._instanceIds = new Map();

		// Map<id, Set<annotation>> of the registered pieces of each building. The displayed ones
		// share the lowest base height among them so the pieces in neighboring tiles meet at the
		// boundary.
		this._piecesById = new Map();

	}

	/**
	 * Applies the settled heights and rebuilds the meshes when the geometry was regenerated.
	 * Call once per frame.
	 * @returns {void}
	 */
	update() {

		const { _batches, _instanceIds } = this;
		if ( this.needsUpdate ) {

			this.needsUpdate = false;
			for ( const [ tileKey, batch ] of [ ..._batches ] ) {

				this._disposeMesh( tileKey );
				this._buildMesh( tileKey, batch.userData.annotations );

			}

		}

		for ( const item of _instanceIds.keys() ) {

			if ( item.needsUpdate ) {

				item.needsUpdate = false;
				this.updateVisibility( item );

			}

		}

	}

	// register the polygons of a tile and build the mesh that holds them, or remove them
	addPolygons( items ) {

		if ( items.length === 0 ) {

			return;

		}

		const { _piecesById, polygons } = this;
		items.forEach( item => {

			if ( ! _piecesById.has( item.id ) ) {

				_piecesById.set( item.id, new Set() );

			}

			_piecesById.get( item.id ).add( item );
			polygons.add( item );

		} );

		this._buildMesh( items[ 0 ].tileKey, items );

	}

	deletePolygons( items ) {

		if ( items.length === 0 ) {

			return;

		}

		const { _piecesById, _instanceIds, polygons } = this;
		items.forEach( item => {

			const pieces = _piecesById.get( item.id );
			pieces.delete( item );
			if ( pieces.size === 0 ) {

				_piecesById.delete( item.id );

			}

			_instanceIds.delete( item );
			polygons.delete( item );

		} );

		this._disposeMesh( items[ 0 ].tileKey );

	}

	// Apply the polygon's "displayed" and "ready" state. A building is drawn once it has settled,
	// since it starts below the terrain, and the pieces of its building are placed again.
	updateVisibility( item ) {

		const batch = this._batches.get( item.tileKey );
		batch.setVisibleAt( this._instanceIds.get( item ), item.displayed && item.ready );
		this._updatePieces( item.id );

	}

	// the mesh sits at the frame of one of its polygons and the instances are placed relative to
	// it, since their matrices are stored as 32 bit floats
	_buildMesh( tileKey, items ) {

		let vertexCount = 0;
		items.forEach( item => {

			vertexCount += item.geometry.attributes.position.count;

		} );

		const origin = items[ 0 ].frame;
		const batch = new BatchedMesh( items.length, vertexCount, 0, this.material );
		origin.decompose( batch.position, batch.quaternion, batch.scale );
		batch.userData.matrixInverse = new Matrix4().copy( origin ).invert();
		batch.userData.annotations = items;
		this.group.add( batch );
		batch.updateMatrixWorld( true );
		this._batches.set( tileKey, batch );

		// the instance ids match the order of the polygons
		items.forEach( item => {

			this._instanceIds.set( item, batch.addInstance( batch.addGeometry( item.geometry ) ) );
			this._applyColor( item );

		} );

		items.forEach( item => this.updateVisibility( item ) );

	}

	_disposeMesh( tileKey ) {

		const batch = this._batches.get( tileKey );
		this.group.remove( batch );
		batch.dispose();
		this._batches.delete( tileKey );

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

		this.material.dispose();
		this._piecesById.clear();

	}

	// place the displayed pieces of a building at the lowest base height among them
	_updatePieces( id ) {

		// pieces that haven't settled yet take the height of the ones that have rather than
		// pulling them down to the bare surface
		const pieces = this._piecesById.get( id );
		let baseHeight = Infinity;
		pieces.forEach( item => {

			if ( item.displayed && item.ready ) {

				baseHeight = Math.min( baseHeight, item.baseHeight );

			}

		} );

		if ( baseHeight === Infinity ) {

			baseHeight = 0;

		}

		pieces.forEach( item => {

			if ( item.displayed ) {

				this._placeInstance( item, baseHeight );

			}

		} );

	}

	// the building sits at the surface frame raised to the base height
	_placeInstance( item, baseHeight ) {

		const batch = this._batches.get( item.tileKey );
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

}
