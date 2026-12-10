import { Frustum, Matrix4, Raycaster, Vector3 } from 'three';
import { LineAnnotation } from './annotations/LineAnnotation.js';
import { PolygonAnnotation } from './annotations/PolygonAnnotation.js';

const PARALLEL_EPSILON = 1e-10;

// Minimum distance a re-cast sample must move before it is committed so terrain refinement
// doesn't jitter settled paths. Measured as a fraction of the item's tile world size so it
// adapts to the surface scale; the ratio matches one meter for a level 16 tile on earth.
const SETTLE_THRESHOLD_TILE_RATIO = 1.6e-3;

const _hit = /* @__PURE__ */ new Vector3();
const _hits = [];
const _spanStart = /* @__PURE__ */ new Vector3();
const _spanEnd = /* @__PURE__ */ new Vector3();
const _sample = /* @__PURE__ */ new Vector3();
const _base = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _cartographic = { lat: 0, lon: 0, height: 0 };

// check if the given raycaster intersects the provided frustum shape
function rayIntersectsFrustum( raycaster, frustum ) {

	// TODO: this function has some false positives and could be improved
	const { ray } = raycaster;
	const { planes } = frustum;
	let t0 = 0;
	let t1 = raycaster.far;

	for ( let i = 0; i < 6; i ++ ) {

		const plane = planes[ i ];

		// positive plane normal points _inside_ the frustum
		const denom = plane.normal.dot( ray.direction );

		if ( Math.abs( denom ) < PARALLEL_EPSILON ) {

			// parallel to the plane — if origin is outside, the ray never enters
			if ( plane.distanceToPoint( ray.origin ) < 0 ) {

				return false;

			}

		} else {

			const t = ray.distanceToPlane( plane );
			if ( denom > 0 ) {

				// entering plane: null means entry is behind the ray origin, no constraint
				if ( t !== null && t > t0 ) {

					t0 = t;

				}

			} else {

				// exiting plane: null means we already exited before the ray origin
				if ( t === null ) {

					return false;

				}

				if ( t < t1 ) {

					t1 = t;

				}

			}

			if ( t0 > t1 ) {

				return false;

			}

		}

	}

	return true;

}

// Takes a set of line or point annotations and "settles" them onto the tile set.
export class SettlingManager {

	get hasPendingWork() {

		return this._queue.size > 0;

	}

	constructor() {

		this.tiles = null;
		this.occupancy = null;
		this.camera = null;
		this.maxSettleTimeMs = 1;

		// custom settling callback ( ray, lat, lon, target ) => boolean overriding the default raycast.
		// When null the default raycast against the tile group is used.
		this.performSettleRaycast = null;

		// raycaster used for the default raycast so plugin objects can be left out of the samples
		this.raycaster = new Raycaster();

		// Optional object providing "sampleCartographicElevation( lat, lon )" used to settle items by
		// sampling elevations directly, which is much faster than raycasting. "performSettleRaycast"
		// takes precedence, and points that no data covers settle to the ellipsoid surface just as a
		// missed raycast does.
		this.elevationSource = null;

		// Optional callback ( lat, lon ) => number | null returning the top of the building at
		// the point, if any, so point annotations settle onto rooftops instead of the terrain.
		this.sampleBuildingHeight = null;

		// items awaiting resettling
		this._queue = new Set();
		this._items = new Set();

		this.needsUpdate = false;
		this._task = null;

		// shared per-tick budget deadline
		this._deadline = 0;

	}

	register( item ) {

		this._items.add( item );
		this._queue.add( item );

	}

	unregister( item ) {

		this._items.delete( item );
		this._queue.delete( item );

	}

	update( ms = this.maxSettleTimeMs ) {

		this.setDeadline( ms );

		// rebuild requeues everything that is still registered
		if ( this.needsUpdate ) {

			this.needsUpdate = false;
			for ( const item of this._items.values() ) {

				this._queue.add( item );

			}

		}

		// tick the forever-running settling task
		if ( this._task === null ) {

			this._task = this._settleGenerator();

		}

		this._task.next();

	}

	// set the deadline the settling task runs until, this many ms from now
	setDeadline( ms = this.maxSettleTimeMs ) {

		this._deadline = performance.now() + ms;

	}

	_deadlineExpired() {

		return performance.now() >= this._deadline;

	}

	// measure the apparent world span of the item's tile at its location on the surface and
	// derive the commit threshold as a fraction of it
	_getSettleThreshold( item ) {

		const { surface } = this.tiles;
		const isLine = item instanceof LineAnnotation;
		const lat = isLine ? item.lat[ 0 ] : item.lat;
		const lon = isLine ? item.lon[ 0 ] : item.lon;

		const lonSpan = 2 * Math.PI / ( 2 ** item.lodLevel );
		const lonEnd = lon + lonSpan <= Math.PI ? lon + lonSpan : lon - lonSpan;
		surface.getCartographicToPosition( lat, lon, 0, _spanStart );
		surface.getCartographicToPosition( lat, lonEnd, 0, _spanEnd );

		return SETTLE_THRESHOLD_TILE_RATIO * _spanStart.distanceTo( _spanEnd );

	}

	_getSettlingRay( lat, lon, raycaster ) {

		// construct a downward ray at the given cartographic point in the local tiles frame
		const { tiles } = this;
		const { origin, direction } = raycaster.ray;

		tiles.surface.getCartographicToPosition( lat, lon, 1e8, origin );
		tiles.surface.getCartographicToPosition( lat, lon, 0, direction );
		direction.sub( origin ).normalize();

		raycaster.far = 2 * 1e8;
		raycaster.firstHitOnly = true;

	}

	// returns false if no tile data covers the point, in which case it settles to the bare surface
	_settleSample( lat, lon, target, threshold ) {

		const { tiles, performSettleRaycast, elevationSource } = this;

		// sample the elevation directly when a source is available, settling to the surface
		// when no data covers the point just as a missed raycast does
		if ( performSettleRaycast === null && elevationSource !== null ) {

			const height = elevationSource.sampleCartographicElevation( lat, lon );
			tiles.surface.getCartographicToPosition( lat, lon, height !== null ? height : 0, _hit );
			if ( _hit.distanceTo( target ) > threshold ) {

				target.copy( _hit );

			}

			return height !== null;

		}

		// cast a ray to snap a single cartographic sample onto the surface
		const { raycaster } = this;
		const { origin, direction } = raycaster.ray;

		// build the local ray and transform to world space for raycasting
		this._getSettlingRay( lat, lon, raycaster );
		origin.applyMatrix4( tiles.group.matrixWorld );
		direction.transformDirection( tiles.group.matrixWorld );

		let hit = false;
		if ( performSettleRaycast !== null ) {

			hit = performSettleRaycast( raycaster.ray, lat, lon, _hit );

		} else {

			_hits.length = 0;
			raycaster.intersectObject( tiles.group, true, _hits );
			if ( _hits.length > 0 ) {

				_hit.copy( _hits[ 0 ].point );
				hit = true;

			}

		}

		if ( hit ) {


			_hit.applyMatrix4( tiles.group.matrixWorldInverse );

		} else {

			// TODO: we are still seeing some points slip through tile gaps - should we hide them in this case?
			tiles.surface.getCartographicToPosition( lat, lon, 0, _hit );

		}

		// only commit the new sample if it moved past the threshold ( the initial settle always
		// commits since target starts at the origin ), so minor re-drapes leave the path unchanged
		if ( _hit.distanceTo( target ) > threshold ) {

			target.copy( _hit );

		}

		return hit;

	}

	*_settleGenerator() {

		// runs forever: each pass classifies, bins, and raycasts whatever is in the
		// queue when the pass begins, yielding whenever the per-tick budget is
		// spent. items added after a pass starts are picked up on the next pass.
		const ndcMatrix = new Matrix4();
		const frustum = new Frustum();
		const intersectingFrustum = new Set();
		const settlingBins = [[], [], [], []];

		while ( true ) {

			const { _queue, _items, tiles, camera, occupancy } = this;

			// classify non-prioritized items by whether their ray intersects the frustum
			if ( camera !== null ) {

				// the frustum may change across the generator calls but it's assumed
				// to not be significant.
				ndcMatrix
					.copy( tiles.group.matrixWorld )
					.premultiply( camera.matrixWorldInverse )
					.premultiply( camera.projectionMatrix );

				frustum.setFromProjectionMatrix( ndcMatrix );

				for ( const item of _queue ) {

					// visible items are prioritized regardless
					if ( occupancy.visible.has( item ) ) {

						continue;

					}

					if ( item instanceof LineAnnotation ) {

						// check if the middle anchor rays intersects the frustum
						const { anchorPositions } = item;
						const anchorPosition = anchorPositions[ anchorPositions.length >> 1 ];
						const { lat, lon } = anchorPosition;

						this._getSettlingRay( lat, lon, this.raycaster );
						if ( rayIntersectsFrustum( this.raycaster, frustum ) ) {

							intersectingFrustum.add( item );
							continue;

						}


					} else {

						// check if the point projection ray intersects the frustum
						this._getSettlingRay( item.lat, item.lon, this.raycaster );
						if ( rayIntersectsFrustum( this.raycaster, frustum ) ) {

							intersectingFrustum.add( item );

						}

					}

					if ( this._deadlineExpired() ) {

						yield;

					}

				}

			}

			// bin items by priority tier
			for ( const item of _queue ) {

				const inFrustum = intersectingFrustum.has( item );
				let tier = 0;
				if ( ! item.ready && inFrustum ) {

					tier = 3;

				} else if ( occupancy.visible.has( item ) ) {

					tier = 2;

				} else if ( inFrustum ) {

					tier = 1;

				}

				settlingBins[ tier ].push( item );

				if ( this._deadlineExpired() ) {

					yield;

				}

			}

			// settle items, draining the highest priority bin first
			for ( let t = settlingBins.length - 1; t >= 0; t -- ) {

				const bin = settlingBins[ t ];
				while ( bin.length > 0 ) {

					const item = bin.pop();
					_queue.delete( item );

					// skip items that were unregistered while queued
					if ( ! _items.has( item ) ) {

						continue;

					}

					// skip disabled items and mark them unsettled so they re-settle if re-enabled
					if ( ! item.enabled ) {

						item.ready = false;
						continue;

					}

					yield* this._settleItem( item );

					// yield between items once the budget is spent
					if ( this._deadlineExpired() ) {

						yield;

					}

				}

			}

			// clear the working state for the next pass
			intersectingFrustum.clear();
			settlingBins.forEach( bins => bins.length = 0 );

			// always yield at the end of a pass so an empty queue can't busy-spin
			yield;

		}

	}

	*_settleItem( item ) {

		// commit threshold scales with the item's tile size, so coarser paths tolerate larger
		// changes before they update
		const threshold = this._getSettleThreshold( item );

		// TODO: add "settling" logic on the classes themselves?
		if ( item instanceof LineAnnotation ) {

			// drape the line onto the surface
			const { _items } = this;
			const { lat, lon, positions } = item;
			for ( let i = 0, l = lat.length; i < l; i ++ ) {

				// TODO: this could request multiple hits and choose the one with a roughly vertical normal and
				// adjusts the line in the least vertical way
				this._settleSample( lat[ i ], lon[ i ], positions[ i ], threshold );

				if ( this._deadlineExpired() ) {

					yield;

					// bail if the item was unregistered while paused
					if ( ! _items.has( item ) ) {

						return;

					}

				}

			}

			// draped positions changed — force the screen transform to recompute even if the
			// camera is static, so the anchor can place without waiting for camera motion
			item.needsUpdate = true;

		} else if ( item instanceof PolygonAnnotation ) {

			// settle the footprint to its lowest exterior vertex so the building doesn't tilt or float,
			// skipping vertices without tile data so they don't drag it to the bare surface
			const { _items } = this;
			const { lat, lon } = item.rings[ 0 ];
			const { frame } = item;
			_base.setFromMatrixPosition( frame );
			_up.setFromMatrixColumn( frame, 2 );

			let minHeight = Infinity;
			for ( let i = 0, l = lat.length; i < l; i ++ ) {

				if ( this._settleSample( lat[ i ], lon[ i ], _sample.set( 0, 0, 0 ), 0 ) ) {

					minHeight = Math.min( minHeight, _up.dot( _sample.sub( _base ) ) );

				}

				if ( this._deadlineExpired() ) {

					yield;

					if ( ! _items.has( item ) ) {

						return;

					}

				}

			}

			if ( minHeight !== Infinity && Math.abs( minHeight - item.baseHeight ) > threshold ) {

				item.baseHeight = minHeight;
				item.needsUpdate = true;

			}

		} else {

			// settle the point onto the surface, or onto the building covering it if that is higher
			const { sampleBuildingHeight, tiles } = this;
			this._settleSample( item.lat, item.lon, item.position, threshold );

			const buildingHeight = sampleBuildingHeight !== null ? sampleBuildingHeight( item.lat, item.lon ) : null;
			if ( buildingHeight !== null && buildingHeight > tiles.surface.getPositionToCartographic( item.position, _cartographic ).height ) {

				tiles.surface.getCartographicToPosition( item.lat, item.lon, buildingHeight, item.position );

			}

		}

		item.ready = true;

	}

}
