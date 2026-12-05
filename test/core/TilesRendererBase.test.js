import { TilesRendererBase, LRUCache, UNLOADED, LOADED, PARSING } from '../../src/core/renderer';

describe( 'TilesRendererBase', () => {

	it( 'should count tiles refused by a full cache in stats.refused', () => {

		const renderer = new TilesRendererBase();
		renderer.lruCache = new LRUCache();
		renderer.lruCache.maxSize = 0;

		const tile = { internal: { loadingState: UNLOADED } };
		renderer.queueTileForDownload( tile );
		renderer.queueTileForDownload( tile );
		renderer.queueTileForDownload( { internal: { loadingState: UNLOADED } } );
		renderer.queueTileForDownload( { internal: { loadingState: LOADED } } );

		expect( renderer.stats.refused ).toBe( 2 );
		expect( renderer.queuedTiles ).toHaveLength( 0 );

	} );

	it( 'should only queue a tile once per update', () => {

		const renderer = new TilesRendererBase();
		renderer.lruCache = new LRUCache();

		const tile = { internal: { loadingState: UNLOADED } };
		renderer.queueTileForDownload( tile );
		renderer.queueTileForDownload( tile );

		expect( renderer.queuedTiles ).toHaveLength( 1 );
		expect( renderer.stats.refused ).toBe( 0 );

	} );

	it( 'should unregister plugin by name', () => {

		const renderer = new TilesRendererBase();

		renderer.registerPlugin( { name: 'test' } );

		expect( renderer.unregisterPlugin( 'test' ) ).toBe( true );

	} );

	it( 'should preprocess newly appended children even if earlier children were already processed', () => {

		const renderer = new TilesRendererBase();
		const processedChild = { children: [] };
		const unprocessedChild = { children: [] };
		const parent = {
			children: [ processedChild, unprocessedChild ],
		};

		renderer.preprocessNode( parent, '', null );
		renderer.preprocessNode( processedChild, '', parent );

		expect( processedChild.traversal ).toBeDefined();
		expect( unprocessedChild.traversal ).toBeUndefined();

		renderer.ensureChildrenArePreprocessed( parent, true );

		expect( unprocessedChild.traversal ).toBeDefined();
		expect( unprocessedChild.parent ).toBe( parent );

	} );

	describe( 'memory', () => {

		// creates a renderer whose tiles add the resources listed in "tile.resources" to the memory tracker
		// when parsed, after waiting for "tile.parseDelay" if present
		function createRenderer() {

			const renderer = new TilesRendererBase();
			renderer.lruCache = new LRUCache();
			renderer.registerPlugin( {
				fetchData: () => Promise.resolve( new ArrayBuffer( 0 ) ),
				parseTile: async ( buffer, tile, extension, url, signal ) => {

					await tile.parseDelay;
					if ( ! signal.aborted ) {

						tile.resources.forEach( ( [ key, bytes ] ) => renderer.memoryTracker.add( tile, key, bytes ) );

					}

				},
			} );

			return renderer;

		}

		function createTile( renderer, resources ) {

			const tile = { content: { uri: 'tile.glb' }, children: [], resources };
			renderer.preprocessNode( tile, 'http://localhost' );
			return tile;

		}

		it( 'should remove the resources of an evicted tile, keeping those shared with other tiles.', async () => {

			const renderer = createRenderer();
			const shared = {};
			const tileA = createTile( renderer, [[ 'a', 1 ], [ shared, 10 ]] );
			const tileB = createTile( renderer, [[ 'b', 2 ], [ shared, 10 ]] );
			await Promise.all( [ renderer.requestTileContents( tileA ), renderer.requestTileContents( tileB ) ] );

			expect( renderer.memoryTracker.total ).toBe( 13 );
			expect( renderer.memoryTracker.labels ).toEqual( { other: 13 } );

			renderer.lruCache.remove( tileA );
			expect( renderer.memoryTracker.total ).toBe( 12 );

			renderer.lruCache.remove( tileB );
			expect( renderer.memoryTracker.total ).toBe( 0 );
			expect( renderer.memoryTracker.owners.size ).toBe( 0 );

		} );

		it( 'should discard a loaded tile and its resources if the cache is full without it.', async () => {

			const renderer = createRenderer();
			renderer.lruCache.maxBytesSize = 10;

			const tile = createTile( renderer, [[ 'tile', 5 ]] );
			const request = renderer.requestTileContents( tile );
			renderer.memoryTracker.add( 'other', 'other', 10 );
			await request;

			expect( renderer.lruCache.has( tile ) ).toBe( false );
			expect( renderer.memoryTracker.total ).toBe( 10 );

		} );

		it( 'should not add the resources of a tile evicted while parsing.', async () => {

			const renderer = createRenderer();

			let finishParse;
			const tile = createTile( renderer, [[ 'tile', 5 ]] );
			tile.parseDelay = new Promise( resolve => finishParse = resolve );

			const request = renderer.requestTileContents( tile );
			while ( tile.internal.loadingState !== PARSING ) {

				await new Promise( resolve => setTimeout( resolve ) );

			}

			renderer.lruCache.remove( tile );
			finishParse();
			await request;

			expect( renderer.memoryTracker.total ).toBe( 0 );
			expect( renderer.memoryTracker.owners.size ).toBe( 0 );

		} );

	} );

} );
