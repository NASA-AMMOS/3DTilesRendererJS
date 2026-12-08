import { Scheduler } from './Scheduler.js';
import { ResourceTracker } from './ResourceTracker.js';

const GIGABYTE_BYTES = 2 ** 30;

/**
 * @callback UnloadPriorityCallback
 * @param {any} a
 * @param {any} b
 * @returns {number}
 */

/**
 * @callback RemoveCallback
 * @param {any} item
 */

/**
 * Least-recently-used cache for managing tile content lifecycle. Tracks which items
 * are in use each frame and evicts unused items when the cache exceeds its size limits.
 */
class LRUCache {

	/**
	 * Total number of bytes used by the resources in `resourceTracker`. Can be used alongside
	 * `maxBytesSize` and `isFull` to adjust settings as memory grows.
	 * @type {number}
	 * @readonly
	 */
	get cachedBytes() {

		return this.resourceTracker.getTotalBytes();

	}

	/**
	 * Comparator used to determine eviction order. Items that sort last are evicted first.
	 * When `null`, eviction order is by last-used time.
	 * @type {UnloadPriorityCallback|null}
	 * @default null
	 */
	get unloadPriorityCallback() {

		return this._unloadPriorityCallback;

	}

	set unloadPriorityCallback( cb ) {

		if ( cb.length === 1 ) {

			console.warn( 'LRUCache: "unloadPriorityCallback" function has been changed to take two arguments.' );
			this._unloadPriorityCallback = ( a, b ) => {

				const valA = cb( a );
				const valB = cb( b );

				if ( valA < valB ) return - 1;
				if ( valA > valB ) return 1;
				return 0;

			};

		} else {

			this._unloadPriorityCallback = cb;

		}

	}

	constructor() {

		/**
		 * Minimum number of items to keep in the cache after eviction.
		 * @type {number}
		 * @default 6000
		 */
		this.minSize = 6000;

		/**
		 * Maximum number of items before eviction is triggered.
		 * @type {number}
		 * @default 8000
		 */
		this.maxSize = 8000;

		/**
		 * Minimum total bytes to retain after eviction.
		 * @note Only works with three.js r166 or higher.
		 * @type {number}
		 * @default ~322MB
		 */
		this.minBytesSize = 0.3 * GIGABYTE_BYTES;

		/**
		 * Maximum total bytes before eviction is triggered.
		 * @note Only works with three.js r166 or higher.
		 * @type {number}
		 * @default ~430MB
		 */
		this.maxBytesSize = 0.4 * GIGABYTE_BYTES;

		/**
		 * Fraction of excess items/bytes to unload per eviction pass.
		 * @type {number}
		 * @default 0.05
		 */
		this.unloadPercent = 0.05;

		/**
		 * If true, items are automatically marked as unused at the start of each eviction pass.
		 * @type {boolean}
		 * @default true
		 */
		this.autoMarkUnused = true;

		/**
		 * Tracks the memory used by the cached items. Since resources may be shared between items,
		 * items are evicted one at a time until the total is within the byte limits.
		 * @type {ResourceTracker}
		 * @readonly
		 */
		this.resourceTracker = new ResourceTracker();

		// "itemSet" doubles as both the list of the full set of items currently
		// stored in the cache (keys) as well as a map to the time the item was last
		// used so it can be sorted appropriately.
		this.itemSet = new Map();
		this.usedSet = new Set();
		this.callbacks = new Map();
		this.unloadingHandle = - 1;
		this.loadedSet = new Set();

		this._unloadPriorityCallback = null;

		// sorted list of items, rebuilt for each unload pass
		this._itemList = [];

		const itemSet = this.itemSet;
		this.defaultPriorityCallback = item => itemSet.get( item );

	}

	/**
	 * Returns whether the cache has reached its maximum item count or byte size.
	 * @returns {boolean}
	 */
	isFull() {

		return this.itemSet.size >= this.maxSize || this.resourceTracker.getTotalBytes() >= this.maxBytesSize;

	}

	// @deprecated
	getMemoryUsage( item ) {

		console.warn( 'LRUCache: "getMemoryUsage" is deprecated. Use "resourceTracker.getBytes", instead.' );
		return this.resourceTracker.getBytes( item );

	}

	// @deprecated
	setMemoryUsage( item, bytes ) {

		console.warn( 'LRUCache: "setMemoryUsage" is deprecated and does nothing. Track memory with "resourceTracker", instead.' );

	}

	/**
	 * Adds an item to the cache. Returns false if the item already exists or the cache is full.
	 * @param {any} item
	 * @param {RemoveCallback} removeCb - Called with the item when it is evicted
	 * @returns {boolean}
	 */
	add( item, removeCb ) {

		const itemSet = this.itemSet;
		if ( itemSet.has( item ) ) {

			return false;

		}

		if ( this.isFull() ) {

			return false;

		}

		const usedSet = this.usedSet;
		const callbacks = this.callbacks;
		usedSet.add( item );
		itemSet.set( item, Date.now() );
		callbacks.set( item, removeCb );

		return true;

	}

	/**
	 * Returns whether the given item is in the cache.
	 * @param {any} item
	 * @returns {boolean}
	 */
	has( item ) {

		return this.itemSet.has( item );

	}

	/**
	 * Removes an item from the cache immediately, invoking its removal callback.
	 * Returns false if the item was not in the cache.
	 * @param {any} item
	 * @returns {boolean}
	 */
	remove( item ) {

		const usedSet = this.usedSet;
		const itemSet = this.itemSet;
		const callbacks = this.callbacks;
		const loadedSet = this.loadedSet;

		if ( itemSet.has( item ) ) {

			callbacks.get( item )( item );

			usedSet.delete( item );
			itemSet.delete( item );
			callbacks.delete( item );
			loadedSet.delete( item );

			return true;

		}

		return false;

	}

	/**
	 * Marks whether an item has finished loading. Unloaded items may be evicted early
	 * when the cache is over its max size limits, even if they are marked as used.
	 * @param {any} item
	 * @param {boolean} value
	 */
	setLoaded( item, value ) {

		const { itemSet, loadedSet } = this;
		if ( itemSet.has( item ) ) {

			if ( value === true ) {

				loadedSet.add( item );

			} else {

				loadedSet.delete( item );

			}

		}

	}

	/**
	 * Marks an item as used in the current frame, preventing it from being evicted.
	 * @param {any} item
	 */
	markUsed( item ) {

		const itemSet = this.itemSet;
		const usedSet = this.usedSet;
		if ( itemSet.has( item ) && ! usedSet.has( item ) ) {

			itemSet.set( item, Date.now() );
			usedSet.add( item );

		}

	}

	/**
	 * Marks an item as unused, making it eligible for eviction.
	 * @param {any} item
	 */
	markUnused( item ) {

		this.usedSet.delete( item );

	}

	/**
	 * Marks all items in the cache as unused.
	 */
	markAllUnused() {

		this.usedSet.clear();

	}

	/**
	 * Returns whether the given item is currently marked as used.
	 * @param {any} item
	 * @returns {boolean}
	 */
	isUsed( item ) {

		return this.usedSet.has( item );

	}

	/**
	 * Evicts unused items until the cache is within its min size and byte limits.
	 * Items are sorted by `unloadPriorityCallback` before eviction.
	 */
	// TODO: this should be renamed because it's not necessarily unloading all unused content
	// Maybe call it "cleanup" or "unloadToMinSize"
	unloadUnusedContent() {

		const {
			unloadPercent,
			minSize,
			maxSize,
			itemSet,
			usedSet,
			loadedSet,
			minBytesSize,
			maxBytesSize,
			resourceTracker,
			_itemList: itemList,
		} = this;

		const unused = itemSet.size - usedSet.size;
		const unloaded = itemSet.size - loadedSet.size;
		const initialBytes = resourceTracker.getTotalBytes();
		const excessNodes = Math.max( Math.min( itemSet.size - minSize, unused ), 0 );
		const excessBytes = initialBytes - minBytesSize;
		const unloadPriorityCallback = this.unloadPriorityCallback || this.defaultPriorityCallback;
		let needsRerun = false;

		const hasNodesToUnload = excessNodes > 0 && unused > 0 || unloaded && itemSet.size > maxSize;
		const hasBytesToUnload = unused && initialBytes > minBytesSize || unloaded && initialBytes > maxBytesSize;
		if ( hasBytesToUnload || hasNodesToUnload ) {

			// rebuild the list of items rather than keeping it in sync so removing an item is cheap
			itemList.length = itemSet.size;

			let i = 0;
			for ( const item of itemSet.keys() ) {

				itemList[ i ] = item;
				i ++;

			}

			// used items should be at the end of the array, "unloaded" items in the middle of the array
			itemList.sort( ( a, b ) => {

				const usedA = usedSet.has( a );
				const usedB = usedSet.has( b );
				if ( usedA === usedB ) {

					const loadedA = loadedSet.has( a );
					const loadedB = loadedSet.has( b );
					if ( loadedA === loadedB ) {

						// Use the sort function otherwise
						// higher priority should be further to the left
						return - unloadPriorityCallback( a, b );

					} else {

						return loadedA ? 1 : - 1;

					}

				} else {

					// If one is used and the other is not move the used one towards the end of the array
					return usedA ? 1 : - 1;

				}

			} );

			// address corner cases where the minSize might be zero or smaller than maxSize - minSize,
			// which would result in a very small or no items being unloaded.
			const maxUnload = Math.max( minSize * unloadPercent, excessNodes * unloadPercent );
			const nodesToUnload = Math.ceil( Math.min( maxUnload, unused, excessNodes ) );
			const maxBytesUnload = Math.max( unloadPercent * excessBytes, unloadPercent * minBytesSize );
			const bytesToUnload = Math.min( maxBytesUnload, excessBytes );

			// the memory freed by an item can't be known ahead of time since its resources may be shared with
			// other items, so items are removed one at a time and the total is checked after each.
			// NOTE: "getBytes" includes resources the item shares with other items, so it's the most removing
			// the item can free rather than what it will free. It's used to avoid evicting past the limits,
			// which can stop eviction early and leave the cache over its limits when resources are shared.
			let index = 0;
			let removedNodes = 0;

			// evict up to the max node or bytes size, keeping one more item over the max bytes limit
			// so the "full" function behaves correctly. Both loops stop at the end of the list so an
			// unreachable byte target can't spin forever.
			while (
				index < itemList.length && (
					resourceTracker.getTotalBytes() > maxBytesSize ||
					itemSet.size > maxSize
				)
			) {

				// removing an item can remove other items as a side effect of its removal callback, such as a
				// tile's virtual children being removed with it, so items no longer in the cache are skipped
				const item = itemList[ index ];
				if ( itemSet.has( item ) ) {

					if (
						usedSet.has( item ) && loadedSet.has( item ) ||
						resourceTracker.getTotalBytes() - resourceTracker.getBytes( item ) < maxBytesSize &&
						itemSet.size <= maxSize
					) {

						break;

					}

					this.remove( item );
					removedNodes ++;

				}

				index ++;

			}

			// evict up to the min node or bytes size, keeping one more item over the min bytes limit
			// so we're meeting it
			while (
				index < itemList.length && (
					initialBytes - resourceTracker.getTotalBytes() < bytesToUnload ||
					removedNodes < nodesToUnload
				)
			) {

				// skip items removed as a side effect of a prior removal
				const item = itemList[ index ];
				if ( itemSet.has( item ) ) {

					if (
						usedSet.has( item ) ||
						resourceTracker.getTotalBytes() - resourceTracker.getBytes( item ) < minBytesSize &&
						removedNodes >= nodesToUnload
					) {

						break;

					}

					this.remove( item );
					removedNodes ++;

				}

				index ++;

			}

			// clear the list so it doesn't hold onto removed items
			itemList.length = 0;

			// if we didn't remove enough nodes or we still have excess bytes and there are nodes to removed
			// then we want to fire another round of unloading
			const removedBytes = initialBytes - resourceTracker.getTotalBytes();
			needsRerun = removedNodes < excessNodes || removedBytes < excessBytes && removedNodes < unused;
			needsRerun = needsRerun && removedNodes > 0;

		}

		if ( needsRerun ) {

			this.unloadingHandle = Scheduler.requestAnimationFrame( () => this.scheduleUnload() );

		}

	}

	/**
	 * Schedules `unloadUnusedContent` to run asynchronously via microtask.
	 */
	scheduleUnload() {

		Scheduler.cancelAnimationFrame( this.unloadingHandle );

		if ( ! this.scheduled ) {

			this.scheduled = true;
			queueMicrotask( () => {

				this.scheduled = false;
				this.unloadUnusedContent();

			} );

		}

	}

}

export { LRUCache };
