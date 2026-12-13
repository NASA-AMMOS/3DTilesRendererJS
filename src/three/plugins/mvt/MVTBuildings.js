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

		// the polygons shown and hidden since the last update
		this._added = new Set();
		this._removed = new Set();

		this._colorMode = ColorMode.NONE;

		// Map<tile key, Set<annotation>> of the displayed polygons, Map<tile key, BatchedMesh>, and
		// Map<annotation, instance id in its tile's mesh>
		this._itemsByTile = new Map();
		this._batches = new Map();
		this._instanceIds = new Map();

		// Map<id, Set<annotation>> of the displayed pieces of each building, which share the lowest
		// base height among them so the pieces in neighboring tiles meet at the boundary
		this._piecesById = new Map();

	}

	/**
	 * Updates the meshes from the polygons that were shown and hidden and applies any settled
	 * frames. Call once per frame.
	 * @returns {void}
	 */
	update() {

		const { _added, _removed, _batches, _instanceIds, _itemsByTile, _piecesById, group } = this;
		const changedIds = new Set();

		// the tiles whose meshes must be rebuilt, which is all of them when the geometry was
		// regenerated
		const changedTiles = new Set();
		if ( this.needsUpdate ) {

			this.needsUpdate = false;
			for ( const tileKey of _itemsByTile.keys() ) {

				changedTiles.add( tileKey );

			}

		}

		_instanceIds.forEach( ( instanceId, item ) => {

			if ( item.needsUpdate ) {

				// a building is displayed once it has settled, since it starts below the terrain
				item.needsUpdate = false;
				_batches.get( item.tileKey ).setVisibleAt( instanceId, item.ready );
				changedIds.add( item.id );

			}

		} );

		// remove the hidden polygons from their tile and building
		for ( const item of _removed ) {

			_itemsByTile.get( item.tileKey ).delete( item );
			_instanceIds.delete( item );
			changedTiles.add( item.tileKey );

			const pieces = _piecesById.get( item.id );
			pieces.delete( item );
			if ( pieces.size === 0 ) {

				_piecesById.delete( item.id );

			}

			changedIds.add( item.id );

		}

		// add the shown polygons to their tile and building
		for ( const item of _added ) {

			if ( ! _itemsByTile.has( item.tileKey ) ) {

				_itemsByTile.set( item.tileKey, new Set() );

			}

			_itemsByTile.get( item.tileKey ).add( item );
			changedTiles.add( item.tileKey );

			if ( ! _piecesById.has( item.id ) ) {

				_piecesById.set( item.id, new Set() );

			}

			_piecesById.get( item.id ).add( item );

		}

		// rebuild the mesh of each changed tile from the polygons it now holds
		changedTiles.forEach( tileKey => {

			const previousBatch = _batches.get( tileKey );
			if ( previousBatch ) {

				group.remove( previousBatch );
				previousBatch.dispose();
				_batches.delete( tileKey );

			}

			const items = _itemsByTile.get( tileKey );
			if ( items.size === 0 ) {

				_itemsByTile.delete( tileKey );
				return;

			}

			let vertexCount = 0;
			let origin = null;
			items.forEach( item => {

				origin = origin || item.frame;
				vertexCount += item.geometry.attributes.position.count;

			} );

			// The mesh sits at the frame of one of its buildings and the instances are placed
			// relative to it, since the instance matrices are stored as 32 bit floats.
			const batch = new BatchedMesh( items.size, vertexCount, 0, this.material );
			batch.sortObjects = false;
			batch.matrixAutoUpdate = false;
			batch.matrix.copy( origin );
			batch.userData.matrixInverse = new Matrix4().copy( origin ).invert();
			batch.userData.annotations = [];
			group.add( batch );
			batch.updateMatrixWorld( true );
			_batches.set( tileKey, batch );

			items.forEach( item => {

				const instanceId = batch.addInstance( batch.addGeometry( item.geometry ) );
				batch.userData.annotations[ instanceId ] = item;
				batch.setVisibleAt( instanceId, item.ready );
				_instanceIds.set( item, instanceId );
				item.needsUpdate = false;

				this._applyColor( item );
				changedIds.add( item.id );

			} );

		} );

		changedIds.forEach( id => this._updatePieces( id ) );
		_added.clear();
		_removed.clear();

	}

	add( item ) {

		this.polygons.add( item );

	}

	delete( item ) {

		this.polygons.delete( item );

	}

	// display or hide the polygon on the next update
	show( item ) {

		this._added.add( item );

	}

	hide( item ) {

		this._removed.add( item );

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
		this._itemsByTile.clear();
		this._instanceIds.clear();

		this.material.dispose();
		this._piecesById.clear();

	}

	// place the pieces of a building at the lowest base height among them
	_updatePieces( id ) {

		// every piece of the building was removed
		const pieces = this._piecesById.get( id );
		if ( ! pieces ) {

			return;

		}

		// pieces that haven't settled yet take the height of the ones that have rather than
		// pulling them down to the bare surface
		let baseHeight = Infinity;
		pieces.forEach( item => {

			if ( item.ready ) {

				baseHeight = Math.min( baseHeight, item.baseHeight );

			}

		} );

		if ( baseHeight === Infinity ) {

			baseHeight = 0;

		}

		pieces.forEach( item => this._placeInstance( item, baseHeight ) );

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
