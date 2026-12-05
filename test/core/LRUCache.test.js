import { LRUCache } from '../../src/core/renderer/utilities/LRUCache.js';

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

		expect( cache.itemList ).toHaveLength( 10 );

		cache.maxSize = 3;
		cache.unloadUnusedContent();
		expect( cache.itemList ).toHaveLength( 3 );

	} );

	it( 'should limit the amount of bytes allowed in the cache.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 5;
		cache.maxBytesSize = 25;
		cache.unloadPercent = 1;

		for ( let i = 0; i < 10; i ++ ) {

			const item = { priority: 1 };
			if ( cache.add( item, () => {} ) ) {

				cache.memoryTracker.add( item, item, 4 );

			}

		}

		expect( cache.itemList ).toHaveLength( 7 );
		expect( cache.cachedBytes ).toEqual( 28 );

		cache.markAllUnused();
		cache.unloadUnusedContent();
		expect( cache.itemList ).toHaveLength( 2 );
		expect( cache.cachedBytes ).toEqual( 8 );

	} );

	it( 'should update memory usage per item when triggered.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 10;
		cache.maxBytesSize = 25;
		cache.unloadPercent = 1;

		const items = new Array( 10 ).fill().map( () => ( { priority: 1 } ) );
		for ( let i = 0; i < 10; i ++ ) {

			cache.add( items[ i ], () => {} );
			cache.memoryTracker.add( items[ i ], items[ i ], 1 );

		}

		expect( cache.cachedBytes ).toEqual( 10 );
		expect( cache.itemList ).toHaveLength( 10 );

		cache.unloadUnusedContent();
		expect( cache.cachedBytes ).toEqual( 10 );
		expect( cache.itemList ).toHaveLength( 10 );

		for ( let i = 0; i < 10; i ++ ) {

			cache.memoryTracker.add( items[ i ], items[ i ], 4 );

		}

		expect( cache.cachedBytes ).toEqual( 40 );
		expect( cache.itemList ).toHaveLength( 10 );

		cache.unloadUnusedContent();
		expect( cache.cachedBytes ).toEqual( 28 );
		expect( cache.itemList ).toHaveLength( 7 );

	} );

	it( 'should count other allocations in the memory tracker toward the byte limits.', () => {

		const cache = new LRUCache();
		cache.maxBytesSize = 25;

		const allocation = {};
		cache.memoryTracker.add( allocation, allocation, 17 );

		const item = { priority: 1 };
		cache.add( item, () => {} );
		cache.memoryTracker.add( item, item, 8 );
		expect( cache.cachedBytes ).toEqual( 25 );
		expect( cache.isFull() ).toBe( true );

		cache.memoryTracker.remove( allocation );
		expect( cache.cachedBytes ).toEqual( 8 );
		expect( cache.isFull() ).toBe( false );

		cache.remove( item );
		expect( cache.cachedBytes ).toEqual( 0 );

	} );

	it( 'should unload items when other allocations exceed the byte limits.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 10;
		cache.maxBytesSize = 25;
		cache.unloadPercent = 1;

		for ( let i = 0; i < 5; i ++ ) {

			const item = { priority: 1 };
			cache.add( item, () => {} );
			cache.memoryTracker.add( item, item, 2 );

		}

		cache.memoryTracker.add( {}, 'allocation', 6 );
		cache.markAllUnused();
		cache.unloadUnusedContent();

		// other allocations are freed by their owner so only items are removed to reach the min bytes size
		expect( cache.itemList ).toHaveLength( 2 );
		expect( cache.cachedBytes ).toEqual( 10 );

	} );

	it( 'should only free resources shared between items once no item holds them.', () => {

		const cache = new LRUCache();
		cache.minBytesSize = 0;
		cache.unloadPercent = 1;

		const shared = {};
		const items = [ {}, {}, {} ];
		items.forEach( item => {

			cache.add( item, () => {} );
			cache.memoryTracker.add( item, item, 1 );
			cache.memoryTracker.add( item, shared, 10 );

		} );

		expect( cache.cachedBytes ).toEqual( 13 );

		cache.markUnused( items[ 0 ] );
		cache.markUnused( items[ 1 ] );
		cache.unloadUnusedContent();
		expect( cache.itemList ).toEqual( [ items[ 2 ] ] );
		expect( cache.cachedBytes ).toEqual( 11 );

		cache.remove( items[ 2 ] );
		expect( cache.cachedBytes ).toEqual( 0 );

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

			cache.add( items[ i ], () => {} );

		}

		expect( cache.isFull() ).toEqual( false );

		// update all items to have a memory quantity that's over the cache limit and update the items
		cache.itemList.forEach( item => cache.memoryTracker.add( item, item, 1 ) );

		expect( cache.isFull() ).toEqual( true );
		expect( cache.itemList ).toHaveLength( 10 );

		cache.unloadUnusedContent();
		expect( cache.isFull() ).toEqual( true );
		expect( cache.itemList ).toHaveLength( 5 );

	} );

	it( 'should round byte sizes so the tracked total matches the summed sizes.', () => {

		const cache = new LRUCache();
		const items = new Array( 16 ).fill().map( ( _, i ) => ( { i } ) );
		items.forEach( item => cache.add( item, () => {} ) );

		for ( let round = 0; round < 60; round ++ ) {

			items.forEach( item => cache.memoryTracker.add( item, item, 1e7 + 0.1 + ( ( round * 104729 + item.i * 1299709 ) % 1000 ) / 3 ) );

		}

		let sum = 0;
		items.forEach( item => sum += cache.memoryTracker.getRemovedBytes( item ) );

		expect( Number.isInteger( cache.cachedBytes ) ).toEqual( true );
		expect( cache.cachedBytes ).toEqual( sum );

	} );

	it( 'should stop evicting at the end of the list even if the tracked total drifts above the summed sizes.', () => {

		const cache = new LRUCache();
		cache.minSize = 0;
		cache.maxSize = Infinity;
		cache.minBytesSize = 0;
		cache.maxBytesSize = Infinity;
		cache.unloadPercent = 1;

		for ( let i = 0; i < 16; i ++ ) {

			const item = {};
			cache.add( item, () => {} );
			cache.memoryTracker.add( item, item, 1e7 );

		}

		// another allocation keeps the total above the summed sizes so the byte target can never be met
		cache.memoryTracker.add( {}, 'allocation', 1 );
		cache.markAllUnused();
		cache.unloadUnusedContent();

		expect( cache.itemList ).toHaveLength( 0 );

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

			cache.add( items[ i ], () => {} );

		}

		expect( cache.isFull() ).toEqual( false );

		// update all items to have a memory quantity that's over the cache limit and update the items
		cache.itemList.forEach( item => {

			cache.memoryTracker.add( item, item, 1 );
			cache.setLoaded( item, true );

		} );

		expect( cache.isFull() ).toEqual( true );
		expect( cache.itemList ).toHaveLength( 10 );

		cache.unloadUnusedContent();
		expect( cache.isFull() ).toEqual( true );
		expect( cache.itemList ).toHaveLength( 10 );

	} );

} );
