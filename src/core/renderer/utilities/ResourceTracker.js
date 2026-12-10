/**
 * @typedef {Object} TrackedResourceOptions
 * @property {string|null} [label=null] Name describing what the memory is used for.
 * @property {number} [bytes=0] Bytes used by the resource.
 * @property {function(any):void|null} [dispose=null] Called with the resource once no owner holds it.
 */

/**
 * Tracks the memory used by resources, like geometry and textures, against owners, like tiles. Resources are
 * reference counted across owners and their "dispose" callback is called once no owner holds them.
 */
export class ResourceTracker {

	constructor() {

		this._owners = new Map();
		this._references = new Map();
		this._totalBytes = 0;

	}

	/**
	 * Adds a reference to the resource for the given owner. The options are taken from the first call to track
	 * the resource, and tracking the same resource twice for one owner does nothing.
	 * @param {any} owner
	 * @param {any} resource
	 * @param {TrackedResourceOptions} [options]
	 */
	track( owner, resource, options = {} ) {

		let resources = this._owners.get( owner );
		if ( ! resources ) {

			resources = new Set();
			this._owners.set( owner, resources );

		}

		if ( resources.has( resource ) ) {

			return;

		}

		resources.add( resource );

		let reference = this._references.get( resource );
		if ( ! reference ) {

			// integer sizes keep the running total exactly equal to the sum of the sizes
			const { label = null, bytes = 0, dispose = null } = options;
			reference = { count: 0, label, bytes: Math.round( bytes ), dispose };
			this._references.set( resource, reference );
			this._totalBytes += reference.bytes;

		}

		reference.count ++;

	}

	/**
	 * Removes the owner's reference to the resource, disposing it if no other owner holds it.
	 * @param {any} owner
	 * @param {any} resource
	 */
	release( owner, resource ) {

		const resources = this._owners.get( owner );
		if ( ! resources || ! resources.has( resource ) ) {

			return;

		}

		resources.delete( resource );
		if ( resources.size === 0 ) {

			this._owners.delete( owner );

		}

		this._releaseReference( resource );

	}

	/**
	 * Removes all of the owner's references, disposing any resources no other owner holds.
	 * @param {any} owner
	 */
	releaseAll( owner ) {

		const resources = this._owners.get( owner );
		if ( ! resources ) {

			return;

		}

		this._owners.delete( owner );
		resources.forEach( resource => this._releaseReference( resource ) );

	}

	/**
	 * Returns the bytes used by the resources the owner holds, including resources shared with other owners.
	 * If a label is given then only resources with that label are counted.
	 * @param {any} owner
	 * @param {string|null} [label=null]
	 * @returns {number}
	 */
	getBytes( owner, label = null ) {

		const resources = this._owners.get( owner );
		if ( ! resources ) {

			return 0;

		}

		let bytes = 0;
		resources.forEach( resource => {

			const reference = this._references.get( resource );
			if ( label === null || reference.label === label ) {

				bytes += reference.bytes;

			}

		} );

		return bytes;

	}

	/**
	 * Returns the bytes used by all tracked resources, counting shared resources once.
	 * @returns {number}
	 */
	getTotalBytes() {

		return this._totalBytes;

	}

	/**
	 * Returns the bytes used by all tracked resources by label, counting shared resources once.
	 * @param {Object<string, number>} [target={}]
	 * @returns {Object<string, number>}
	 */
	getBytesByLabel( target = {} ) {

		this._references.forEach( ( { label, bytes } ) => {

			target[ label ] = ( target[ label ] || 0 ) + bytes;

		} );

		return target;

	}

	_releaseReference( resource ) {

		const reference = this._references.get( resource );
		reference.count --;
		if ( reference.count === 0 ) {

			this._references.delete( resource );
			this._totalBytes -= reference.bytes;
			if ( reference.dispose ) {

				reference.dispose( resource );

			}

		}

	}

}
