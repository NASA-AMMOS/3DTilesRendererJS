import { EventDispatcher } from 'three';
import { ScreenOccupationManager } from './ScreenOccupationManager.js';

// Version of the screen occupation manager that delays event firing to
// prevent flickering
export class DelayedScreenOccupationManager extends EventDispatcher {

	// pass through fields
	get camera() {

		return this.manager.camera;

	}

	set camera( v ) {

		this.manager.camera = v;

	}

	get matrix() {

		return this.manager.matrix;

	}

	get useEllipsoidSurface() {

		return this.manager.useEllipsoidSurface;

	}

	set useEllipsoidSurface( v ) {

		this.manager.useEllipsoidSurface = v;

	}

	get resolution() {

		return this.manager.resolution;

	}

	get size() {

		return this.manager.size;

	}

	set size( v ) {

		this.manager.size = v;

	}

	get cells() {

		return this.manager.cells;

	}

	get working() {

		return this.manager.working;

	}

	get hasPendingWork() {

		return this._showTimers.size > 0 || this._hideTimers.size > 0 || this.manager.hasPendingWork;

	}

	get sortValueCallback() {

		return this.manager.sortValueCallback;

	}

	set sortValueCallback( v ) {

		this.manager.sortValueCallback = v;

	}

	get maxUpdateTimeMs() {

		return this.manager.maxUpdateTimeMs;

	}

	set maxUpdateTimeMs( v ) {

		this.manager.maxUpdateTimeMs = v;

	}

	get buffer() {

		return this.manager.buffer;

	}

	set buffer( v ) {

		this.manager.buffer = v;

	}

	get needsUpdate() {

		return this.manager.needsUpdate;

	}

	set needsUpdate( v ) {

		this.manager.needsUpdate = v;

	}

	constructor() {

		super();

		this.manager = new ScreenOccupationManager();

		this.visible = new Set();
		this.showDelay = 0.5;
		this.hideDelay = 0.5;

		// item -> timer
		this._showTimers = new Map();
		this._hideTimers = new Map();
		this._lastUpdateTime = - 1;

		this.added = new Set();
		this.removed = new Set();

		this.manager.addEventListener( 'change', ( { added, removed } ) => {

			const { _showTimers, _hideTimers, visible } = this;

			// mark timers to visibility
			for ( const item of added ) {

				_hideTimers.delete( item );
				if ( ! visible.has( item ) ) {

					// the display period begins as soon as the show timer starts
					item.onShown();
					_showTimers.set( item, 0 );

				}

			}

			// mark timers to hidden
			for ( const item of removed ) {

				// a deleted show timer means the item was never displayed
				if ( _showTimers.delete( item ) ) {

					item.onHidden();

				} else if ( visible.has( item ) ) {

					_hideTimers.set( item, 0 );

				}

			}

		} );

	}

	// pass through to the underlying occupation manager
	register( item ) {

		return this.manager.register( item );

	}

	unregister( item ) {

		this.manager.unregister( item );

	}

	syncItems() {

		this.manager.syncItems();

	}

	// whether the item is displayed or waiting on the show delay to be displayed
	isVisible( item ) {

		return this.visible.has( item ) || this._showTimers.has( item );

	}

	// complete any in-flight update pass on the underlying occupation manager immediately
	flush() {

		this.manager.flush();

	}

	update( ...args ) {

		const now = performance.now() / 1000;
		const dt = this._lastUpdateTime < 0 ? 0 : Math.min( now - this._lastUpdateTime, 0.1 );
		this._lastUpdateTime = now;

		// fires 'changed' synchronously, populating the timers
		this.manager.update( ...args );

		const {
			_showTimers,
			_hideTimers,
			visible,
			added,
			removed,
			showDelay,
			hideDelay,
		} = this;

		// added / removed accumulate until reset() is called so multiple calls to "update" do not
		// break the caller behavior
		const currTime = performance.now();
		for ( const [ item, elapsed ] of _showTimers ) {

			const next = elapsed + dt;
			if ( next >= showDelay ) {

				_showTimers.delete( item );
				visible.add( item );
				added.add( item );
				removed.delete( item );
				item.visibleTime = currTime;

			} else {

				_showTimers.set( item, next );

			}

		}

		// increment the timers for removed items
		for ( const [ item, elapsed ] of _hideTimers ) {

			const next = elapsed + dt;
			if ( next >= hideDelay || ! item.valid ) {

				_hideTimers.delete( item );
				visible.delete( item );
				removed.add( item );
				added.delete( item );
				item.onHidden();

			} else {

				_hideTimers.set( item, next );

			}

		}

		// Keep items that are still lingering laid out at the current view so they don't freeze
		// or squish while the timer runs. Items whose layout is no longer valid begin hiding and
		// trigger a placement pass so they are removed or placed validly again.
		for ( const item of visible.values() ) {

			item.visibleDuration = currTime - item.visibleTime;
			this.manager.refreshLayout( item );

			if ( item.valid === false && ! _hideTimers.has( item ) ) {

				_hideTimers.set( item, 0 );
				this.manager.needsUpdate = true;

			}

		}

		if ( added.size > 0 || removed.size > 0 ) {

			this.dispatchEvent( { type: 'change', added, removed } );

		}

	}

	// Immediately complete every pending show / hide timer so a change takes effect immediately. Flushed items
	// are merged into `added` / `removed` and intended to be called right after update() so the caller reads
	// the combined result.
	finishAnimations() {

		const { _showTimers, _hideTimers, visible, added, removed } = this;
		const currTime = performance.now();

		for ( const item of _showTimers.keys() ) {

			visible.add( item );
			added.add( item );
			removed.delete( item );
			item.visibleTime = currTime;

		}

		_showTimers.clear();

		for ( const item of _hideTimers.keys() ) {

			visible.delete( item );
			removed.add( item );
			added.delete( item );
			item.onHidden();

		}

		_hideTimers.clear();

	}

	// clear the accumulated added / removed deltas. Call once per consume cycle after the caller
	// has read them, so ticks between frames can keep accumulating into the same sets.
	reset() {

		this.added.clear();
		this.removed.clear();

	}

}
