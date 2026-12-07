/**
 * Tracks resources like geometry and textures against owners like tiles. Resources are reference counted
 * across owners and disposed once no owner holds them. Engines override "disposeResource" and
 * "getResourceBytes" for their resource types.
 */
export class ResourceTrackerBase {

	constructor() {

		this._owners = new Map();
		this._references = new Map();

	}

	/**
	 * Adds a reference to the resource for the given owner. Tracking the same resource twice for one owner
	 * does nothing.
	 * @param {any} owner
	 * @param {any} resource
	 */
	track( owner, resource ) {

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

			reference = { count: 0, bytes: this.getResourceBytes( resource ) };
			this._references.set( resource, reference );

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
	 * Returns the bytes used by the resources the owner holds.
	 * @param {any} owner
	 * @returns {number}
	 */
	getBytes( owner ) {

		const resources = this._owners.get( owner );
		if ( ! resources ) {

			return 0;

		}

		let bytes = 0;
		resources.forEach( resource => {

			bytes += this._references.get( resource ).bytes;

		} );

		return bytes;

	}

	// Overrideable
	getResourceBytes( resource ) {

		return 0;

	}

	disposeResource( resource ) {

		resource.dispose();

	}

	_releaseReference( resource ) {

		const reference = this._references.get( resource );
		reference.count --;
		if ( reference.count === 0 ) {

			this._references.delete( resource );
			this.disposeResource( resource );

		}

	}

}
