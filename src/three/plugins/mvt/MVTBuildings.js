/** @import { Material } from 'three' */
/** @import { PolygonAnnotation } from './annotations/PolygonAnnotation.js' */
import { BatchedMesh, Color, Group, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { ColorManager } from './debug/ColorManager.js';
import { FadeManager } from '3d-tiles-renderer/core/plugins';
import { FadeMaterialManager } from '../fade/FadeMaterialManager.js';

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
 * @private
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
	 * @param {Material} [options.material] - Material for the buildings, which must use vertex colors. Each tile's mesh uses a clone of it.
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
		 * Material for the buildings, cloned for each tile's mesh.
		 * @type {Material}
		 */
		this.material = material;

		// the registered polygons, and whether the displayed meshes must be rebuilt since the
		// geometry was generated again
		this.polygons = new Set();
		this.needsUpdate = false;

		this._colorMode = ColorMode.NONE;

		// the polygons to add and remove on the next update
		this._added = new Set();
		this._removed = new Set();

		// Map<tile key, Set<annotation>>, Map<tile key, BatchedMesh>, and
		// Map<annotation, instance id in its tile's mesh>
		this._itemsByTile = new Map();
		this._batches = new Map();
		this._instanceIds = new Map();

		// Map<id, Set<annotation>> of the pieces of each building. They share the lowest base
		// height among them so the pieces in neighboring tiles meet at the boundary.
		this._piecesById = new Map();

		// Whether any building was added, removed, displayed, or moved. Cleared by the caller once
		// it's been read.
		this.changed = false;

		// Each tile's mesh fades in and out with the same dithered fade as the tiles. The fade is
		// tracked by tile key so it carries over to a rebuilt mesh, and the mesh of a removed tile
		// is kept until it has faded out.
		this._fadeManager = new FadeManager();
		this._fadeMaterialManager = new FadeMaterialManager();
		this._fadeManager.onFadeComplete = ( tileKey, visible ) => {

			const batch = this._batches.get( tileKey );
			this._fadeMaterialManager.setFade( batch, 0, 0 );
			if ( this._itemsByTile.has( tileKey ) ) {

				batch.visible = visible;

			} else {

				this._batches.delete( tileKey );
				this._disposeBatch( batch );

			}

		};

	}

	// whether any mesh is fading in or out
	get isFading() {

		return this._fadeManager.fadeCount > 0;

	}

	// Returns the height of the roof of the highest displayed building covering the point, or null
	// if there is none.
	sampleBuildingHeight( lat, lon ) {

		let result = null;
		this._batches.forEach( batch => {

			// skip the tiles that don't cover the point
			const { bounds, annotations } = batch.userData;
			if ( lon < bounds[ 0 ] || lat < bounds[ 1 ] || lon > bounds[ 2 ] || lat > bounds[ 3 ] ) {

				return;

			}

			for ( let i = 0, l = annotations.length; i < l; i ++ ) {

				const item = annotations[ i ];
				if ( item.ready && item.displayed && item.containsPoint( lat, lon ) ) {

					const roofHeight = item.placedBaseHeight + item.height;
					if ( result === null || roofHeight > result ) {

						result = roofHeight;

					}

				}

			}

		} );

		return result;

	}

	/**
	 * Applies the added and removed polygons, rebuilds the meshes of the tiles they belong to, and
	 * applies any settled heights. Call once per frame.
	 * @returns {void}
	 */
	update() {

		const { _added, _removed, _batches, _instanceIds, _itemsByTile, _piecesById, _fadeManager, _fadeMaterialManager, polygons, group } = this;
		const changedIds = new Set();
		const changedTiles = new Set();

		// every mesh is rebuilt when the geometry was regenerated
		if ( this.needsUpdate ) {

			this.needsUpdate = false;
			for ( const tileKey of _itemsByTile.keys() ) {

				changedTiles.add( tileKey );

			}

		}

		// remove the polygons from their tile and building
		for ( const item of _removed ) {

			_itemsByTile.get( item.tileKey ).delete( item );
			_instanceIds.delete( item );
			polygons.delete( item );
			changedTiles.add( item.tileKey );

			const pieces = _piecesById.get( item.id );
			pieces.delete( item );
			if ( pieces.size === 0 ) {

				_piecesById.delete( item.id );

			}

			changedIds.add( item.id );

		}

		// add the polygons to their tile and building
		for ( const item of _added ) {

			if ( ! _itemsByTile.has( item.tileKey ) ) {

				_itemsByTile.set( item.tileKey, new Set() );

			}

			if ( ! _piecesById.has( item.id ) ) {

				_piecesById.set( item.id, new Set() );

			}

			_itemsByTile.get( item.tileKey ).add( item );
			_piecesById.get( item.id ).add( item );
			polygons.add( item );
			changedTiles.add( item.tileKey );

		}

		_added.clear();
		_removed.clear();

		// rebuild the mesh of each changed tile from the polygons it now holds
		changedTiles.forEach( tileKey => {

			const previousBatch = _batches.get( tileKey );
			if ( previousBatch ) {

				this.changed = true;

			}

			const items = _itemsByTile.get( tileKey );
			if ( items.size === 0 ) {

				_itemsByTile.delete( tileKey );
				if ( previousBatch && ! _fadeManager.isFading( tileKey ) ) {

					_batches.delete( tileKey );
					this._disposeBatch( previousBatch );

				}

				return;

			}

			let vertexCount = 0;
			let origin = null;
			const bounds = [ Infinity, Infinity, - Infinity, - Infinity ];
			items.forEach( item => {

				origin = origin || item.frame;
				vertexCount += item.geometry.attributes.position.count;
				bounds[ 0 ] = Math.min( bounds[ 0 ], item.bounds[ 0 ] );
				bounds[ 1 ] = Math.min( bounds[ 1 ], item.bounds[ 1 ] );
				bounds[ 2 ] = Math.max( bounds[ 2 ], item.bounds[ 2 ] );
				bounds[ 3 ] = Math.max( bounds[ 3 ], item.bounds[ 3 ] );

			} );

			// Each tile's mesh has its own material since the fade is set on the material. A rebuilt
			// mesh takes over the material and visibility of the one it replaces so its fade continues.
			let material;
			if ( previousBatch ) {

				material = previousBatch.material;
				group.remove( previousBatch );
				previousBatch.dispose();

			} else {

				material = this.material.clone();
				_fadeMaterialManager.prepareMaterial( material );

			}

			// The mesh sits at the frame of one of its polygons and the instances are placed
			// relative to it, since their matrices are stored as 32 bit floats.
			const batch = new BatchedMesh( items.size, vertexCount, 0, material );
			origin.decompose( batch.position, batch.quaternion, batch.scale );
			batch.sortObjects = false;
			batch.userData.matrixInverse = new Matrix4().copy( origin ).invert();
			batch.userData.annotations = [];
			batch.userData.bounds = bounds;
			batch.visible = previousBatch ? previousBatch.visible : false;
			group.add( batch );
			batch.updateMatrixWorld( true );
			_batches.set( tileKey, batch );

			items.forEach( item => {

				const instanceId = batch.addInstance( batch.addGeometry( item.geometry ) );
				batch.userData.annotations[ instanceId ] = item;
				_instanceIds.set( item, instanceId );
				item.needsUpdate = false;

				this._applyColor( item );
				this.updateVisibility( item );
				changedIds.add( item.id );

			} );

		} );

		// a building is displayed once it has settled, since it starts below the terrain
		for ( const item of _instanceIds.keys() ) {

			if ( item.needsUpdate ) {

				item.needsUpdate = false;
				this.updateVisibility( item );
				changedIds.add( item.id );

			}

		}

		changedIds.forEach( id => this._updatePieces( id ) );

		// advance the fades
		_fadeManager.update();
		_fadeManager.forEachObject( ( tileKey, { fadeIn, fadeOut } ) => {

			_fadeMaterialManager.setFade( _batches.get( tileKey ), fadeIn, fadeOut );

		} );

	}

	// add or remove a polygon on the next update
	add( item ) {

		this._added.add( item );

	}

	delete( item ) {

		// a polygon added and removed before an update was never applied
		if ( ! this._added.delete( item ) ) {

			this._removed.add( item );

		}

	}

	// Apply the polygon's "displayed" state to its tile's mesh and its "ready" state to its
	// instance. A polygon that isn't in a mesh yet is initialized when the mesh is built.
	updateVisibility( item ) {

		const { _fadeManager } = this;
		const instanceId = this._instanceIds.get( item );
		if ( instanceId !== undefined ) {

			// the polygons of a tile are displayed together, so the mesh fades as a whole
			const { tileKey } = item;
			const batch = this._batches.get( tileKey );
			const displayed = batch.visible && ! _fadeManager.isFadingOut( tileKey );
			if ( displayed !== item.displayed ) {

				if ( item.displayed ) {

					batch.visible = true;
					_fadeManager.fadeIn( tileKey );

				} else {

					_fadeManager.fadeOut( tileKey );

				}

			}

			batch.setVisibleAt( instanceId, item.ready );
			this.changed = true;

		}

	}

	/**
	 * Disposes every mesh and the materials.
	 * @returns {void}
	 */
	dispose() {

		this._batches.forEach( batch => this._disposeBatch( batch ) );
		this._batches.clear();
		this._instanceIds.clear();
		this._itemsByTile.clear();
		this._added.clear();
		this._removed.clear();

		this.material.dispose();
		this._piecesById.clear();

	}

	_disposeBatch( batch ) {

		this.group.remove( batch );
		batch.material.dispose();
		batch.dispose();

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
		item.placedBaseHeight = baseHeight;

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
