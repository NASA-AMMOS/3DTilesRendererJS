/**
 * Tracks the bytes of resources allocated by any system, such as the geometry and textures of tiles in an LRU
 * cache or image overlay tiles, so memory limits account for all of it together. Each resource is added under
 * the owners holding it, such as the tiles using it, and counted once in the total until no owner holds it.
 */
export class MemoryTracker {

	constructor() {

		/**
		 * Total number of bytes of the resources held by any owner.
		 * @type {number}
		 * @readonly
		 */
		this.total = 0;

		/**
		 * Total number of bytes per resource label, such as "geometry" or "texture".
		 * @type {Object<string, number>}
		 * @readonly
		 */
		this.labels = {};

		// resource key -> { bytes, count, label } where "count" is the number of owners holding it
		this.resources = new Map();

		// owner -> set of held resource keys
		this.owners = new Map();

	}

	/**
	 * Adds the resource under the given owner, updating its size and label if it is already tracked.
	 * @param {any} owner
	 * @param {any} key
	 * @param {number} bytes
	 * @param {string} [label='other'] Category the bytes are totaled under in `labels`.
	 */
	add( owner, key, bytes, label = 'other' ) {

		const { resources, owners } = this;

		// integer sizes keep the incremental total exactly equal to the sum of the sizes
		bytes = Math.round( bytes );

		let resource = resources.get( key );
		if ( resource ) {

			this._addBytes( resource.label, - resource.bytes );

		} else {

			resource = { bytes: 0, count: 0, label };
			resources.set( key, resource );

		}

		resource.bytes = bytes;
		resource.label = label;
		this._addBytes( label, bytes );

		let held = owners.get( owner );
		if ( ! held ) {

			held = new Set();
			owners.set( owner, held );

		}

		if ( ! held.has( key ) ) {

			held.add( key );
			resource.count ++;

		}

	}

	/**
	 * Removes the given resource from the owner, or every resource it holds if no key is given. Resources no
	 * longer held by any owner are removed from the total.
	 * @param {any} owner
	 * @param {any} [key=null]
	 */
	remove( owner, key = null ) {

		const { resources, owners } = this;
		const held = owners.get( owner );
		if ( ! held ) {

			return;

		}

		const keys = key === null ? [ ...held ] : [ key ];
		for ( const key of keys ) {

			if ( ! held.delete( key ) ) {

				continue;

			}

			const resource = resources.get( key );
			resource.count --;
			if ( resource.count === 0 ) {

				this._addBytes( resource.label, - resource.bytes );
				resources.delete( key );

			}

		}

		if ( held.size === 0 ) {

			owners.delete( owner );

		}

	}

	/**
	 * Returns the bytes that removing the owner would free, which excludes resources other owners hold.
	 * @param {any} owner
	 * @returns {number}
	 */
	getRemovedBytes( owner ) {

		let bytes = 0;
		this.forEachResource( owner, ( key, resourceBytes, count ) => {

			if ( count === 1 ) {

				bytes += resourceBytes;

			}

		} );

		return bytes;

	}

	/**
	 * Calls the callback with the key, bytes, number of owners, and label of each resource the owner holds.
	 * @param {any} owner
	 * @param {function(any,number,number,string):void} callback
	 */
	forEachResource( owner, callback ) {

		const { resources, owners } = this;
		const held = owners.get( owner );
		if ( held ) {

			for ( const key of held ) {

				const { bytes, count, label } = resources.get( key );
				callback( key, bytes, count, label );

			}

		}

	}

	_addBytes( label, bytes ) {

		const { labels } = this;
		labels[ label ] = ( labels[ label ] || 0 ) + bytes;
		this.total += bytes;

	}

}
