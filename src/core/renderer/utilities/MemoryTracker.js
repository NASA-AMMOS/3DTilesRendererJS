/**
 * Tracks the bytes allocated by any system, such as the tiles in an LRU cache, images shared between tiles, or
 * image overlay tiles, so memory limits account for all of it together. Each allocation is set under a key and
 * deleted when it is freed.
 */
export class MemoryTracker {

	constructor() {

		/**
		 * Total number of bytes allocated.
		 * @type {number}
		 * @readonly
		 */
		this.total = 0;

		this.allocations = new Map();

	}

	/**
	 * Returns the bytes allocated under the given key, or 0 if there are none.
	 * @param {any} key
	 * @returns {number}
	 */
	get( key ) {

		return this.allocations.get( key ) || 0;

	}

	/**
	 * Sets the bytes allocated under the given key, replacing any previous amount.
	 * @param {any} key
	 * @param {number} bytes
	 */
	set( key, bytes ) {

		// integer sizes keep the incremental total exactly equal to the sum of the sizes
		bytes = Math.round( bytes );
		this.total += bytes - this.get( key );
		this.allocations.set( key, bytes );

	}

	/**
	 * Removes the bytes allocated under the given key.
	 * @param {any} key
	 */
	delete( key ) {

		this.total -= this.get( key );
		this.allocations.delete( key );

	}

}
