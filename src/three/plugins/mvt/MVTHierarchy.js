import { EventDispatcher } from 'three';

const UNLOADED = 0;
const LOADING = 1;
const LOADED = 2;
const FAILED = 3;
const TIMER_DURATION = 150;

function getChildKey( x, y ) {

	return ( x * 1 ) | ( y * 2 );

}

function getKey( x, y, level ) {

	return `${ x }_${ y }_${ level }`;

}

class MVTTile {

	constructor() {

		this.parent = null;
		this.x = 0;
		this.y = 0;
		this.level = 0;

		this.children = new Array( 4 ).fill( null );
		this.childCount = 0;

		this.loadingState = UNLOADED;
		this.loadPromise = null;
		this.visible = false;
		this.target = 0;

		// ref count of callers that want this tile's content loaded ahead of it being displayed.
		// Prefetched tiles load and stay resident but never display on their own.
		this.prefetch = 0;

		// how long the tile has been wanted, which must reach TIMER_DURATION before it loads
		this.loadDelay = 0;

		// how much longer the tile stays wanted after its last target is removed
		this.linger = 0;

		// state resolved each update:
		// - wanted: the tile is targeted, lingering, or completing a set of four
		// - used: the tile is wanted or a tile below it is
		// - settled: the tile has loaded and its content is ready to replace other tiles
		// - ready: the tile, or the used tiles below that replace it, can replace other tiles
		// - subtreeExclusive: a tile below it is exclusive
		this.wanted = false;
		this.used = false;
		this.hasUsedChildren = false;
		this.settled = false;
		this.ready = false;
		this.subtreeExclusive = false;

		// A displayed tile is exclusive when no tile above or below it is. Tiles are displayed as
		// soon as they load so they can overlap, while exclusive tiles never do.
		this.exclusive = false;

		this._key = null;
		this._index = null;

	}

	getKey() {

		if ( this._key === null ) {

			this._key = `${ this.x }_${ this.y }_${ this.level }`;

		}

		return this._key;

	}

	getIndex() {

		if ( this._index === null ) {

			this._index = getChildKey( this.x % 2, this.y % 2 );

		}

		return this._index;

	}

	addChild( child ) {

		const index = child.getIndex();
		if (
			this.children[ index ] ||
			( child.x >> 1 ) !== this.x ||
			( child.y >> 1 ) !== this.y ||
			( child.level - 1 ) !== this.level
		) {

			throw new Error();

		}

		child.parent = this;
		this.children[ index ] = child;
		this.childCount ++;

	}

	remove() {

		if ( this.childCount > 0 ) {

			throw new Error();

		}

		this.parent.childCount --;
		this.parent.children[ this.getIndex() ] = null;
		this.parent = null;

	}

}

const _toPrune = new Set();
export class MVTHierarchy extends EventDispatcher {

	constructor() {

		super();

		this.root = new MVTTile();
		this.cache = {
			[ this.root.getKey() ]: this.root,
		};

		// Functions taking a tile's x, y, level. "loadTile" returns the content, a promise for it, or
		// null when the tile has none. "unloadTile" is called once the tile is no longer needed.
		this.loadTile = null;
		this.unloadTile = null;

		// Returns whether a loaded tile is ready to replace the tiles displayed above and below it.
		// The tile itself is displayed as soon as it has loaded.
		this.isTileReady = () => true;
		this._lastTime = - 1;

		// When true the tiles replacing a tile always load as a full set of four. When false only
		// the tiles that are used load, like the "loadSiblings" option of the tiles renderer.
		this.loadSiblings = true;

	}

	// A tile is displayed as soon as it has loaded, so displayed tiles can overlap. Exclusive tiles
	// never overlap: a tile stays exclusive until every used tile below it is ready and then they
	// replace it together, and exclusive tiles stay until the tile replacing them is ready.
	update() {

		const now = performance.now();
		const lastTime = this._lastTime === - 1 ? now : this._lastTime;
		const dt = now - lastTime;
		this._lastTime = now;

		const { root } = this;
		const scope = this;

		// first pass: find the tiles that are targeted or have a targeted tile below them
		updateUsed( root );

		// second pass: load the wanted tiles and find the tiles that are ready to be displayed
		updateLoading( root, false, false );

		// third pass: choose the tiles to display
		updateVisibility( root, false, false );

		_toPrune.forEach( tile => this._deleteTile( tile ) );
		_toPrune.clear();

		function updateUsed( tile ) {

			// keep the tile wanted for a short time after its last target is removed so it doesn't flash
			if ( tile.target > 0 ) {

				tile.linger = TIMER_DURATION;

			} else {

				tile.linger = Math.max( tile.linger - dt, 0 );

			}

			let used = tile.linger > 0;
			let subtreeExclusive = false;
			const { children } = tile;
			for ( let i = 0, l = children.length; i < l; i ++ ) {

				const child = children[ i ];
				if ( child !== null ) {

					updateUsed( child );
					used = used || child.used;
					subtreeExclusive = subtreeExclusive || child.exclusive || child.subtreeExclusive;

				}

			}

			tile.used = used;
			tile.subtreeExclusive = subtreeExclusive;

		}

		// "completesSet" is set for the four tiles of a full set. "ancestorWanted" is set below a
		// wanted tile.
		function updateLoading( tile, completesSet, ancestorWanted ) {

			const wanted = tile.linger > 0 || completesSet;
			tile.wanted = wanted;
			if ( wanted ) {

				tile.used = true;
				tile.loadDelay = Math.min( tile.loadDelay + dt, TIMER_DURATION );

			} else {

				tile.loadDelay = 0;

			}

			// load the tile once it has been wanted for long enough, or right away if it's prefetched,
			// and release it once nothing wants it and it's no longer displayed
			const shouldLoad = tile.loadDelay === TIMER_DURATION || tile.prefetch > 0;
			const shouldRelease = ! wanted && ! tile.visible && tile.prefetch === 0;
			if ( shouldLoad && tile.loadingState === UNLOADED ) {

				tile.loadingState = LOADING;

				const { x, y, level } = tile;
				const result = scope.loadTile( x, y, level );
				if ( result instanceof Promise ) {

					// the result is ignored if the tile has been unloaded or loaded again since
					tile.loadPromise = result;
					result
						.then( res => {

							if ( tile.loadingState === LOADING && tile.loadPromise === result ) {

								tile.loadingState = LOADED;

							}

						} )
						.catch( err => {

							if ( tile.loadingState === LOADING && tile.loadPromise === result ) {

								tile.loadingState = err.name === 'AbortError' ? UNLOADED : FAILED;

							}

						} );

				} else {

					tile.loadingState = result !== null ? LOADED : FAILED;

				}

			} else if ( shouldRelease && tile.loadingState !== UNLOADED ) {

				scope.unloadTile( tile.x, tile.y, tile.level );
				tile.loadingState = UNLOADED;

			}

			const { children } = tile;
			let hasUsedChildren = false;
			for ( let i = 0, l = children.length; i < l; i ++ ) {

				const child = children[ i ];
				if ( child !== null && child.used ) {

					hasUsedChildren = true;

				}

			}

			// The used tiles below replace this tile. They are completed to a full set of four when
			// "loadSiblings" is set, or below a wanted tile so none of its area is left empty.
			const completeChildSet = hasUsedChildren && ( scope.loadSiblings || wanted || ancestorWanted );
			if ( completeChildSet && tile.childCount < 4 ) {

				for ( let cy = 0; cy <= 1; cy ++ ) {

					for ( let cx = 0; cx <= 1; cx ++ ) {

						scope._ensureTile( 2 * tile.x + cx, 2 * tile.y + cy, tile.level + 1 );

					}

				}

			}

			let usedChildrenReady = true;
			for ( let i = 0, l = children.length; i < l; i ++ ) {

				const child = children[ i ];
				if ( child !== null ) {

					updateLoading( child, completeChildSet, wanted || ancestorWanted );
					if ( child.used && ! child.ready ) {

						usedChildrenReady = false;

					}

				}

			}

			// a tile stays settled once its content has been ready
			const { x, y, level } = tile;
			const loaded = tile.loadingState === LOADED;
			tile.settled = loaded && ( tile.settled || scope.isTileReady( x, y, level ) );

			// a tile with used tiles below it is ready once they all are, otherwise once it has
			// settled. Failed tiles count so the rest of a set can display without them.
			tile.hasUsedChildren = hasUsedChildren;
			if ( hasUsedChildren ) {

				tile.ready = usedChildrenReady;

			} else {

				tile.ready = tile.settled || tile.loadingState === FAILED;

			}

		}

		// "ancestorExclusive" is set below an exclusive tile, so nothing below it is exclusive. "hold"
		// is set below a wanted tile that isn't ready, so the tiles there stay until it can replace
		// them.
		function updateVisibility( tile, ancestorExclusive, hold ) {

			const { children } = tile;
			const loaded = tile.loadingState === LOADED;
			let setExclusive = false;
			let setVisible = false;
			let childHold = hold;

			if ( hold ) {

				setExclusive = tile.exclusive && ! ancestorExclusive;
				setVisible = tile.visible;

			} else if ( tile.hasUsedChildren ) {

				// The tile is exclusive until the used tiles below are all ready and replace it, unless
				// some of them already are exclusive. It's displayed as soon as it has loaded if it's
				// targeted, and stays displayed until it is replaced.
				if ( ! tile.ready ) {

					setExclusive = tile.settled && ! tile.subtreeExclusive && ! ancestorExclusive;
					setVisible = setExclusive || loaded && ( tile.visible || tile.linger > 0 );

				}

			} else if ( tile.wanted ) {

				// the tile is displayed as soon as it has loaded and is exclusive once it's ready
				setExclusive = tile.settled && ! ancestorExclusive;
				setVisible = loaded;
				childHold = ! tile.ready;

			}

			let tileRequired = tile.visible || tile.used || tile.prefetch > 0 || tile.loadingState !== UNLOADED;
			for ( let i = 0, l = children.length; i < l; i ++ ) {

				const child = children[ i ];
				if ( child !== null ) {

					tileRequired = updateVisibility( child, ancestorExclusive || setExclusive, childHold ) || tileRequired;

				}

			}

			// an exclusive tile is always displayed, so the exclusive state is removed before the tile
			// is hidden and set after it is displayed
			if ( tile.exclusive && ! setExclusive ) {

				tile.exclusive = false;
				scope.dispatchEvent( { type: 'toggle-exclusive', exclusive: false, x: tile.x, y: tile.y, level: tile.level } );

			}

			if ( setVisible !== tile.visible ) {

				tile.visible = setVisible;

				scope.dispatchEvent( {
					type: 'toggle',
					visible: setVisible,
					x: tile.x,
					y: tile.y,
					level: tile.level,
				} );

			}

			if ( setExclusive && ! tile.exclusive ) {

				tile.exclusive = true;
				scope.dispatchEvent( { type: 'toggle-exclusive', exclusive: true, x: tile.x, y: tile.y, level: tile.level } );

			}

			if ( tile !== scope.root && ! tileRequired ) {

				_toPrune.add( tile );

			}

			return tileRequired;

		}

	}

	getVisibleTiles() {

		let arr = [];
		for ( const key in this.cache ) {

			const child = this.cache[ key ];

			if ( child.visible ) {

				arr.push( child );

			}

		}

		return arr;

	}

	setTargetState( x, y, l, target ) {

		if ( target ) {

			const tile = this._ensureTile( x, y, l );
			tile.target ++;

		} else {

			const tile = this.cache[ getKey( x, y, l ) ];
			if ( ! tile || tile.target <= 0 ) {

				throw new Error( 'MVTHierarchy: target ref count went negative — mismatched calls.' );

			}

			tile.target --;

		}

	}

	// Marks a tile as wanted ahead of being displayed, so its content is loaded and held resident
	// without it becoming visible on its own.
	setPrefetchState( x, y, l, state ) {

		if ( state ) {

			const tile = this._ensureTile( x, y, l );
			tile.prefetch ++;

		} else {

			const tile = this.cache[ getKey( x, y, l ) ];
			if ( ! tile || tile.prefetch <= 0 ) {

				throw new Error( 'MVTHierarchy: prefetch ref count went negative — mismatched calls.' );

			}

			tile.prefetch --;

		}

	}

	_deleteTile( tile ) {

		if ( tile === this.root ) {

			throw new Error();

		}

		const { cache } = this;
		const { x, y, level } = tile;
		const key = getKey( x, y, level );
		if ( ! ( key in cache ) ) {

			throw new Error();

		}

		cache[ key ].remove();
		delete cache[ key ];

	}

	_ensureTile( x, y, level ) {

		const { cache } = this;
		const key = getKey( x, y, level );
		if ( key in cache ) {

			return cache[ key ];

		}

		const child = new MVTTile();
		child.x = x;
		child.y = y;
		child.level = level;

		const parentX = x >> 1;
		const parentY = y >> 1;
		const parentLevel = level - 1;
		const parent = this._ensureTile( parentX, parentY, parentLevel );
		parent.addChild( child );

		cache[ child.getKey() ] = child;
		return child;

	}

}
