import { LRUCache } from '../../src/core/renderer/utilities/LRUCache.js';

// sets the memory used by the item in the cache's tracker
function setItemBytes( cache, item, bytes ) {

	cache.resourceTracker.release( item, item );
	cache.resourceTracker.track( item, item, { bytes } );

}

// returns a removal callback that releases the item's memory
function releaseItem( cache ) {

	return item => cache.resourceTracker.releaseAll( item );

}

describe( 'LRUCache', () => {

	it( 'should not allow the same object to be added more than once.', () => {

		const cache = new LRUCache();
		const A = {};

		expect( cache.add( A, () => {} ) ).toEqual( true );
		expect( cache.add( A, () => {} ) ).toEqual( false );
		expect( cache.remove( A ) ).toEqual( true );
		expect( cache.remove( A ) ).toEqual( false );

	} );

	it( 'should not allow adding if the cache is full.', () => {

		const cache = new LRUCache();
		cache.minSize = cache.maxSize = 1;

		expect( cache.isFull() ).toEqual( false );

		cache.add( {}, () => {} );
		expect( cache.add( {}, () => {} ) ).toEqual( false );
		expect( cache.isFull() ).toEqual( true );

	} );

	it( 'should fire the callback when removing an item.', () => {

		const cache = new LRUCache();
		const A = {};
		let called = false;
		cache.add( A, () => called = true );

		expect( called ).toEqual( false );
		cache.remove( A );
		expect( called ).toEqual( true );

	} );

	it( 'should mark an item as used when adding.', () => {

		const cache = new LRUCache();
		cache.minSize = 0;
		cache.maxSize = 1;

		cache.add( {}, () => {} );

		expect( cache.isFull() ).toEqual( true );
		cache.unloadUnusedContent();
		expect( cache.isFull() ).toEqual( true );
		cache.markAllUnused();
		cache.unloadUnusedContent();

		expect( cache.isFull() ).toEqual( false );

	} );

	it( 'should sort before unloading', () => {

		const cache = new LRUCache();
		cache.unloadPriorityCallback = ( itemA, itemB ) => itemA.priority - itemB.priority;
		cache.minSize = 0;
		cache.maxSize = 10;
		cache.unloadPercent = 1;

		const arr = [];
		const unloadCallback = item => {

			arr.push( item.priority );

		};

		const P1 = { priority: 1 };
		const P2 = { priority: 2 };
		const P3 = { priority: 3 };
		const P4 = { priority: 4 };

		cache.add( P1, unloadCallback );
		cache.add( P2, unloadCallback );
		cache.add( P3, unloadCallback );
		cache.add( P4, unloadCallback );

		cache.markAllUnused();
		cache.markUsed( P2 );
		cache.markUsed( P3 );

		cache.unloadUnusedContent();
		expect( arr ).toEqual( [ 4, 1 ] );

	} );

	it( 'should evict items if they are the max item length even if they are used.', () => {

		const cache = new LRUCache();
		cache.unloadPriorityCallback = ( itemA, itemB ) => itemA.priority - itemB.priority;
		cache.minSize = 0;
		cache.maxSize = 10;

		for ( let i = 0; i < 10; i ++ ) {

			const item = { priority: 1 };
			cache.add( item, () => {} );
			cache.markUsed( item );

		}

		expect( cache.itemSet.size ).toBe( 10 );

		cache.maxSize = 3;
		cache.unloadUnusedContent();
		expect( cache.itemSet.size ).toBe( 3 );

	} );

	it( 'should limit the amount of bytes allowed in the cache.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 5;
		cache.maxBytesSize = 25;
		cache.unloadPercent = 1;

		for ( let i = 0; i < 10; i ++ ) {

			const item = { priority: 1 };
			if ( cache.add( item, releaseItem( cache ) ) ) {

				setItemBytes( cache, item, 4 );

			}

		}

		expect( cache.itemSet.size ).toBe( 7 );
		expect( cache.cachedBytes ).toEqual( 28 );

		cache.markAllUnused();
		cache.unloadUnusedContent();
		expect( cache.itemSet.size ).toBe( 2 );
		expect( cache.cachedBytes ).toEqual( 8 );

	} );

	it( 'should update memory usage per item when triggered.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 10;
		cache.maxBytesSize = 25;
		cache.unloadPercent = 1;

		const items = new Array( 10 ).fill().map( () => ( { priority: 1 } ) );
		for ( let i = 0; i < 10; i ++ ) {

			cache.add( items[ i ], releaseItem( cache ) );
			setItemBytes( cache, items[ i ], 1 );

		}

		expect( cache.cachedBytes ).toEqual( 10 );
		expect( cache.itemSet.size ).toBe( 10 );

		cache.unloadUnusedContent();
		expect( cache.cachedBytes ).toEqual( 10 );
		expect( cache.itemSet.size ).toBe( 10 );

		for ( let i = 0; i < 10; i ++ ) {

			setItemBytes( cache, items[ i ], 4 );

		}

		expect( cache.cachedBytes ).toEqual( 40 );
		expect( cache.itemSet.size ).toBe( 10 );

		cache.unloadUnusedContent();
		expect( cache.cachedBytes ).toEqual( 28 );
		expect( cache.itemSet.size ).toBe( 7 );

	} );

	it( 'should allow for unloading "used" items if they are unloaded and above the max bytes size threshold.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 0;
		cache.maxBytesSize = 5;
		cache.unloadPercent = 1;
		cache.computeMemoryUsageCallback = () => null;

		// insert items with unknown memory quantity
		const items = new Array( 10 ).fill().map( () => ( { priority: 1 } ) );
		for ( let i = 0; i < 10; i ++ ) {

			cache.add( items[ i ], releaseItem( cache ) );

		}

		expect( cache.isFull() ).toEqual( false );

		// update all items to have a memory quantity that's over the cache limit and update the items
		cache.itemSet.forEach( ( time, item ) => setItemBytes( cache, item, 1 ) );

		expect( cache.isFull() ).toEqual( true );
		expect( cache.itemSet.size ).toBe( 10 );

		cache.unloadUnusedContent();
		expect( cache.isFull() ).toEqual( true );
		expect( cache.itemSet.size ).toBe( 5 );

	} );

	it( 'should skip items removed by another item\'s removal callback during eviction.', () => {

		const cache = new LRUCache();
		cache.minSize = 0;
		cache.unloadPercent = 1;

		// removing the parent also removes its child, like tiles removing their virtual children
		const child = {};
		const parent = {};
		const removed = [];
		cache.add( parent, item => {

			removed.push( item );
			cache.remove( child );

		} );
		cache.add( child, item => removed.push( item ) );
		cache.add( {}, item => removed.push( item ) );

		cache.markAllUnused();
		cache.unloadUnusedContent();

		expect( cache.itemSet.size ).toBe( 0 );
		expect( removed ).toHaveLength( 3 );
		expect( new Set( removed ).size ).toBe( 3 );

	} );

	it( 'should check the tracked total after each eviction when items share memory.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 0;
		cache.maxBytesSize = 15;
		cache.unloadPercent = 1;

		// three items share one resource so evicting the first two frees nothing
		const shared = {};
		const items = new Array( 3 ).fill().map( () => ( {} ) );
		items.forEach( item => cache.add( item, releaseItem( cache ) ) );
		items.forEach( item => cache.resourceTracker.track( item, shared, { bytes: 20 } ) );

		expect( cache.cachedBytes ).toEqual( 20 );

		cache.markAllUnused();
		cache.unloadUnusedContent();
		expect( cache.itemSet.size ).toBe( 0 );
		expect( cache.cachedBytes ).toEqual( 0 );

	} );

	it( 'should stop evicting at the end of the list even if the byte target can never be met.', () => {

		const cache = new LRUCache();
		cache.minSize = 0;
		cache.maxSize = Infinity;
		cache.minBytesSize = 0;
		cache.maxBytesSize = Infinity;
		cache.unloadPercent = 1;

		// memory held by an owner outside of the cache is never freed by evicting items
		cache.resourceTracker.track( {}, {}, { bytes: 10 } );

		for ( let i = 0; i < 16; i ++ ) {

			const item = {};
			cache.add( item, releaseItem( cache ) );
			setItemBytes( cache, item, 1e7 );

		}

		cache.markAllUnused();
		cache.unloadUnusedContent();

		expect( cache.itemSet.size ).toBe( 0 );
		expect( cache.cachedBytes ).toEqual( 10 );

	} );

	it( 'should not unload "used" items if they are loaded and above the max bytes size threshold.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 0;
		cache.maxBytesSize = 5;
		cache.unloadPercent = 1;
		cache.computeMemoryUsageCallback = () => null;

		// insert items with unknown memory quantity
		const items = new Array( 10 ).fill().map( () => ( { priority: 1 } ) );
		for ( let i = 0; i < 10; i ++ ) {

			cache.add( items[ i ], releaseItem( cache ) );

		}

		expect( cache.isFull() ).toEqual( false );

		// update all items to have a memory quantity that's over the cache limit and update the items
		cache.itemSet.forEach( ( time, item ) => {

			setItemBytes( cache, item, 1 );
			cache.setLoaded( item, true );

		} );

		expect( cache.isFull() ).toEqual( true );
		expect( cache.itemSet.size ).toBe( 10 );

		cache.unloadUnusedContent();
		expect( cache.isFull() ).toEqual( true );
		expect( cache.itemSet.size ).toBe( 10 );

	} );

} );
