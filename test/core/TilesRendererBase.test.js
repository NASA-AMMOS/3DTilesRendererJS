import {
	TilesRendererBase,
	LRUCache,
	PriorityQueue,
	DownloadPriorityQueue,
	UNLOADED,
	LOADED,
	FAILED,
} from '../../src/core/renderer';

// Creates a renderer with its own cache and queues and a plugin that loads every tile, tracking the given
// amount of content memory during parse the way the engine renderers do.
function createLoadingRenderer( { bytes = 40, fail = false } = {} ) {

	const renderer = new TilesRendererBase();
	renderer.lruCache = new LRUCache();
	renderer.downloadQueue = new DownloadPriorityQueue();
	renderer.parseQueue = new PriorityQueue();

	const contents = [];
	renderer.registerPlugin( {
		fetchData: () => fail ? Promise.reject( new Error( 'Load failed' ) ) : Promise.resolve( new ArrayBuffer( 4 ) ),
		parseTile: ( buffer, tile ) => {

			const content = { disposed: 0 };
			contents.push( content );
			renderer.resourceTracker.track( tile, content, { bytes, dispose: c => c.disposed ++ } );
			return Promise.resolve();

		},
	} );

	return { renderer, contents };

}

function createTile( bytesUsed = 0 ) {

	return {
		content: { uri: 'tile.glb' },
		internal: { loadingState: UNLOADED, basePath: 'http://localhost', bytesUsed },
		engineData: {},
		traversal: {},
		children: [],
	};

}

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

	it( 'should reserve the memory a tile last used while it loads again.', () => {

		const renderer = new TilesRendererBase();
		renderer.lruCache = new LRUCache();
		renderer.registerPlugin( { fetchData: () => new Promise( () => {} ) } );

		const tile = {
			content: { uri: 'tile.glb' },
			internal: { loadingState: UNLOADED, basePath: 'http://localhost', bytesUsed: 100 },
			engineData: {},
			traversal: {},
		};

		renderer.requestTileContents( tile );
		expect( renderer.resourceTracker.getBytes( tile ) ).toBe( 100 );
		expect( renderer.lruCache.cachedBytes ).toBe( 100 );

		// disposing the tile before it loads releases the reservation and keeps the saved size
		renderer.lruCache.remove( tile );
		expect( renderer.lruCache.cachedBytes ).toBe( 0 );
		expect( tile.internal.bytesUsed ).toBe( 100 );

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

} );

describe( 'TilesRendererBase preprocessTileset', () => {

	const TILESET_URL = 'http://localhost/data/tileset.json';

	function createTileset() {

		return {
			asset: { version: '1.1' },
			geometricError: 10,
			root: { geometricError: 0, children: [] },
		};

	}

	beforeEach( () => {

		vi.stubGlobal( 'window', { location: { href: 'http://localhost/' } } );

	} );

	afterEach( () => {

		vi.unstubAllGlobals();

	} );

	it( 'should keep the tileset on its root tile.', async () => {

		const renderer = new TilesRendererBase();
		const tileset = createTileset();
		await renderer.preprocessTileset( tileset, TILESET_URL );

		expect( tileset.root.internal.tileset ).toBe( tileset );
		expect( tileset.root.internal.basePath ).toBe( 'http://localhost/data' );

	} );

	it.each( [
		[ 'http://localhost/tileset.json', 'http://localhost' ],
		[ 'http://localhost/', 'http://localhost' ],
		[ './tileset.json', 'http://localhost/app' ],
		[ 'tileset.json', 'http://localhost/app' ],
		[ '/tileset.json', 'http://localhost' ],
	] )( 'should set the base path of "%s" to the directory "%s" without a trailing slash.', async ( url, basePath ) => {

		vi.stubGlobal( 'window', { location: { href: 'http://localhost/app/index.html' } } );

		const renderer = new TilesRendererBase();
		const tileset = createTileset();
		await renderer.preprocessTileset( tileset, url );

		expect( tileset.root.internal.basePath ).toBe( basePath );

	} );

	it( 'should request the content of a tileset at the root of a domain without a double slash.', async () => {

		const renderer = new TilesRendererBase();
		renderer.lruCache = new LRUCache();
		renderer.downloadQueue = new DownloadPriorityQueue();
		renderer.parseQueue = new PriorityQueue();

		const urls = [];
		renderer.registerPlugin( {
			fetchData: url => {

				urls.push( url );
				return Promise.resolve( new ArrayBuffer( 4 ) );

			},
			parseTile: () => Promise.resolve(),
		} );

		const tileset = createTileset();
		tileset.root.content = { uri: 'tile.glb' };
		await renderer.preprocessTileset( tileset, 'http://localhost/tileset.json' );
		await renderer.requestTileContents( tileset.root );

		expect( urls ).toEqual( [ 'http://localhost/tile.glb' ] );

	} );

	it( 'should process the root tile and then wait for the plugins to process the tileset.', async () => {

		const renderer = new TilesRendererBase();
		const calls = [];
		let resolve;
		renderer.registerPlugin( {
			preprocessTileset: ( ...args ) => {

				calls.push( args );
				return new Promise( r => resolve = r );

			},
		} );

		const tileset = createTileset();
		const parent = { geometricError: 0, children: [] };
		renderer.preprocessNode( parent, 'http://localhost', null );

		let resolved = false;
		const promise = renderer.preprocessTileset( tileset, TILESET_URL, parent ).then( () => resolved = true );

		// the root tile is processed before the plugins are called
		expect( calls ).toEqual( [[ tileset, TILESET_URL, parent ]] );
		expect( tileset.root.traversal ).toBeDefined();
		expect( tileset.root.parent ).toBe( parent );
		expect( tileset.root.internal.tileset ).toBe( tileset );

		await Promise.resolve();
		expect( resolved ).toBe( false );

		resolve();
		await promise;
		expect( resolved ).toBe( true );

	} );

	// loads an external tileset as the content of a tile, with a plugin "preprocessTileset" that waits to resolve
	function loadExternalTileset() {

		const renderer = new TilesRendererBase();
		renderer.lruCache = new LRUCache();
		renderer.downloadQueue = new DownloadPriorityQueue();
		renderer.parseQueue = new PriorityQueue();

		const events = [];
		renderer.dispatchEvent = e => events.push( e.type );

		const external = createTileset();
		const hook = { resolve: null };
		renderer.registerPlugin( {
			fetchData: () => Promise.resolve( external ),
			preprocessTileset: () => new Promise( resolve => hook.resolve = resolve ),
		} );

		const tile = {
			content: { uri: 'external.json' },
			internal: { loadingState: UNLOADED, basePath: 'http://localhost/data', bytesUsed: 0, depth: 0, depthFromRenderedParent: 0 },
			engineData: {},
			traversal: {},
			children: [],
		};

		const promise = renderer.requestTileContents( tile );
		return { renderer, events, external, hook, tile, promise };

	}

	it( 'should add an external tileset once the plugins have processed it.', async () => {

		const { events, external, hook, tile, promise } = loadExternalTileset();
		await vi.waitFor( () => expect( hook.resolve ).toBeTypeOf( 'function' ) );
		expect( tile.children ).toEqual( [] );

		hook.resolve();
		await promise;
		expect( tile.children ).toEqual( [ external.root ] );
		expect( tile.internal.loadingState ).toBe( LOADED );
		expect( events ).toContain( 'load-tileset' );

	} );

	it( 'should not add an external tileset if its tile is disposed while the plugins process it.', async () => {

		const { renderer, events, hook, tile, promise } = loadExternalTileset();
		await vi.waitFor( () => expect( hook.resolve ).toBeTypeOf( 'function' ) );

		renderer.lruCache.remove( tile );
		hook.resolve();
		await promise;

		expect( tile.children ).toEqual( [] );
		expect( tile.internal.loadingState ).toBe( UNLOADED );
		expect( events ).not.toContain( 'load-tileset' );

	} );

} );

describe( 'TilesRendererBase memory', () => {

	afterEach( () => {

		vi.restoreAllMocks();

	} );

	it( 'should release the reservation once the tile loads and count its content instead.', async () => {

		const { renderer } = createLoadingRenderer( { bytes: 40 } );
		const tile = createTile( 100 );

		const promise = renderer.requestTileContents( tile );
		expect( renderer.lruCache.cachedBytes ).toBe( 100 );

		await promise;
		expect( tile.internal.loadingState ).toBe( LOADED );
		expect( renderer.resourceTracker.getBytes( tile ) ).toBe( 40 );
		expect( renderer.lruCache.cachedBytes ).toBe( 40 );

	} );

	it( 'should save the memory a loaded tile used and dispose its content when it is removed.', async () => {

		const { renderer, contents } = createLoadingRenderer( { bytes: 40 } );
		const tile = createTile();

		await renderer.requestTileContents( tile );
		renderer.lruCache.remove( tile );

		expect( tile.internal.bytesUsed ).toBe( 40 );
		expect( contents[ 0 ].disposed ).toBe( 1 );
		expect( renderer.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should reserve the saved memory again when the tile is loaded again.', async () => {

		const { renderer, contents } = createLoadingRenderer( { bytes: 40 } );
		const tile = createTile();

		await renderer.requestTileContents( tile );
		renderer.lruCache.remove( tile );

		const promise = renderer.requestTileContents( tile );
		expect( renderer.lruCache.cachedBytes ).toBe( 40 );

		await promise;
		expect( renderer.lruCache.cachedBytes ).toBe( 40 );
		expect( contents ).toHaveLength( 2 );
		expect( contents[ 1 ].disposed ).toBe( 0 );

	} );

	it( 'should release the reservation when the tile fails to load.', async () => {

		vi.spyOn( console, 'error' ).mockImplementation( () => {} );

		const { renderer } = createLoadingRenderer( { fail: true } );
		const tile = createTile( 100 );

		await renderer.requestTileContents( tile );
		expect( tile.internal.loadingState ).toBe( FAILED );
		expect( renderer.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should discard a newly loaded tile that does not fit when no memory was reserved.', async () => {

		const { renderer, contents } = createLoadingRenderer( { bytes: 40 } );
		renderer.lruCache.maxBytesSize = 30;
		const tile = createTile();

		await renderer.requestTileContents( tile );
		expect( renderer.lruCache.has( tile ) ).toBe( false );
		expect( contents[ 0 ].disposed ).toBe( 1 );
		expect( renderer.lruCache.cachedBytes ).toBe( 0 );

	} );

	it( 'should keep a newly loaded tile whose memory was reserved even if the cache is full.', async () => {

		const { renderer } = createLoadingRenderer( { bytes: 40 } );
		renderer.lruCache.maxBytesSize = 30;
		const tile = createTile( 100 );

		await renderer.requestTileContents( tile );
		expect( renderer.lruCache.has( tile ) ).toBe( true );
		expect( renderer.lruCache.cachedBytes ).toBe( 40 );

	} );

	it( 'should stop adding tiles once reserved memory fills the cache.', () => {

		const { renderer } = createLoadingRenderer();
		renderer.lruCache.maxBytesSize = 150;
		const tiles = [ createTile( 100 ), createTile( 100 ), createTile( 100 ) ];

		tiles.forEach( tile => renderer.requestTileContents( tile ) );
		expect( tiles.map( tile => renderer.lruCache.has( tile ) ) ).toEqual( [ true, true, false ] );
		expect( renderer.lruCache.cachedBytes ).toBe( 200 );

	} );

	it( 'should warn when deprecated memory functions are used.', () => {

		const warn = vi.spyOn( console, 'warn' ).mockImplementation( () => {} );
		const renderer = new TilesRendererBase();
		renderer.lruCache = new LRUCache();
		const tile = createTile();
		renderer.resourceTracker.track( tile, {}, { bytes: 10 } );

		expect( renderer.getBytesUsed( tile ) ).toBe( 10 );
		expect( renderer.calculateBytesUsed( tile ) ).toBe( 10 );
		expect( renderer.lruCache.getMemoryUsage( tile ) ).toBe( 10 );
		renderer.recalculateBytesUsed();
		renderer.lruCache.setMemoryUsage( tile, 100 );
		renderer.registerPlugin( { calculateBytesUsed: () => 100 } );

		expect( warn ).toHaveBeenCalledTimes( 6 );
		expect( renderer.lruCache.cachedBytes ).toBe( 10 );

	} );

} );
