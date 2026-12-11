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

		// time the tile has been wanted, it loads at TIMER_DURATION
		this.loadTimer = 0;

		// time the tile stays wanted after its last target is removed
		this.hideTimer = 0;

		// state set each update:
		// - used: this tile or a tile below it is wanted
		// - settled: loaded and able to replace other tiles
		// - ready: this tile, or the used tiles below it, can replace other tiles
		// - subtreeExclusive: a tile below it is exclusive
		this.used = false;
		this.hasUsedChildren = false;
		this.settled = false;
		this.ready = false;
		this.subtreeExclusive = false;

		// displayed tiles can overlap, exclusive tiles never do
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

		// returns whether a loaded tile can replace other tiles
		this.isTileReady = () => true;

		// returns whether a loaded tile has nothing to display exclusively, so it's never exclusive
		// and the tiles around it don't wait to replace it
		this.isTileEmpty = () => false;
		this._lastTime = - 1;

		// when true the tiles replacing a tile always load as a full set of four
		this.loadSiblings = false;

	}

	// Tiles are displayed as soon as they load, so they can overlap. Exclusive tiles never overlap:
	// a tile stays exclusive until the tiles replacing it are all ready.
	update() {

		const now = performance.now();
		const lastTime = this._lastTime === - 1 ? now : this._lastTime;
		const dt = now - lastTime;
		this._lastTime = now;

		const { root } = this;
		const scope = this;

		// find the used tiles, load them, then choose the tiles to display
		updateUsed( root );
		updateLoading( root, false, false );
		updateVisibility( root, false, false );

		_toPrune.forEach( tile => this._deleteTile( tile ) );
		_toPrune.clear();

		function updateUsed( tile ) {

			// keep the tile wanted briefly after its last target is removed so it doesn't flash
			if ( tile.target > 0 ) {

				tile.hideTimer = TIMER_DURATION;

			} else {

				tile.hideTimer = Math.max( tile.hideTimer - dt, 0 );

			}

			let used = tile.hideTimer > 0;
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

		// - completesSet: the parent needs all four of its children, so this tile is wanted even if
		// it isn't targeted
		// - ancestorWanted: a tile above this one is wanted
		function updateLoading( tile, completesSet, ancestorWanted ) {

			const wanted = tile.hideTimer > 0 || completesSet;
			if ( wanted ) {

				tile.used = true;
				tile.loadTimer = Math.min( tile.loadTimer + dt, TIMER_DURATION );

			} else {

				tile.loadTimer = 0;

			}

			// prefetched tiles load right away, and tiles unload once they're unwanted and hidden
			const shouldLoad = tile.loadTimer === TIMER_DURATION || tile.prefetch > 0;
			const shouldRelease = ! wanted && ! tile.visible && tile.prefetch === 0;
			if ( shouldLoad && tile.loadingState === UNLOADED ) {

				tile.loadingState = LOADING;

				const { x, y, level } = tile;
				const result = scope.loadTile( x, y, level );
				if ( result instanceof Promise ) {

					// The result is ignored if the tile has been unloaded or loaded again since. Unloading
					// leaves "loadPromise" in place, so "loadingState" is what catches an unloaded tile,
					// and "loadPromise" catches one that has started a newer load.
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

			// tiles below a wanted tile load as a full set of four so none of its area is left empty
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

			// a tile stays settled once it has been ready
			const loaded = tile.loadingState === LOADED;
			tile.settled = loaded && ( tile.settled || scope.isTileReady( tile.x, tile.y, tile.level ) );

			// failed tiles count as ready so the rest of a set can display without them
			tile.hasUsedChildren = hasUsedChildren;
			if ( hasUsedChildren ) {

				tile.ready = usedChildrenReady;

			} else {

				tile.ready = tile.settled || tile.loadingState === FAILED;

			}

		}

		// "ancestorExclusive" is set below an exclusive tile. "hold" is set below a wanted tile that
		// isn't ready, so the tiles there stay as they are until it can replace them.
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

				// the tile stays displayed and exclusive until the used tiles below are all ready
				if ( ! tile.ready ) {

					setExclusive = ( tile.settled || tile.exclusive ) && ! tile.subtreeExclusive && ! ancestorExclusive;

					// an exclusive tile is always displayed. Otherwise a loaded tile stays displayed if
					// it already is, and is displayed if it's targeted itself.
					const keepVisible = loaded && tile.visible;
					const targetedAndLoaded = loaded && tile.hideTimer > 0;
					setVisible = setExclusive || keepVisible || targetedAndLoaded;

				}

			} else if ( tile.used ) {

				// The tile is displayed once loaded. It's exclusive right away when there are no
				// exclusive tiles in its area to replace, and otherwise once it's ready to replace them.
				const replacesTiles = ancestorExclusive || tile.subtreeExclusive;
				setExclusive = loaded && ! ancestorExclusive && ( tile.settled || ! replacesTiles );
				setVisible = loaded;
				childHold = ! tile.ready;

			}

			if ( setExclusive && loaded && scope.isTileEmpty( tile.x, tile.y, tile.level ) ) {

				setExclusive = false;

			}

			let tileRequired = tile.visible || tile.used || tile.prefetch > 0 || tile.loadingState !== UNLOADED;
			for ( let i = 0, l = children.length; i < l; i ++ ) {

				const child = children[ i ];
				if ( child !== null ) {

					tileRequired = updateVisibility( child, ancestorExclusive || setExclusive, childHold ) || tileRequired;

				}

			}

			// an exclusive tile is always displayed, so exclusive is removed before hiding and set after showing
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
