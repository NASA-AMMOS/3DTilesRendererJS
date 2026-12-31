import { describe, it, expect, vi } from 'vitest';
import { Color, DataTexture, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3, BufferGeometry, Float32BufferAttribute } from 'three';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { DataCache } from '../src/three/plugins/images/utils/DataCache.js';
import { ProjectionScheme } from '../src/three/plugins/images/utils/ProjectionScheme.js';
import { ImageOverlayPlugin } from '../src/three/plugins/images/ImageOverlayPlugin.js';

function source( { metadataPending = false, split = false, cartographic = false } = {} ) {

	let ready;
	const metadata = new Promise( r => {

		ready = r;

	} );
	if ( ! metadataPending ) ready();
	const requests = [];
	const disposed = [];
	class Cache extends DataCache {

		fetchItem( range ) {

			let resolve, reject;
			const promise = new Promise( ( r, j ) => {

				resolve = r; reject = j;

			} );
			// Observe rejection before optional cleanup.
			promise.catch( () => {} );
			requests.push( { range: [ ...range ], promise, resolve, reject, texture: null } );
			return promise;

		}
		disposeItem( texture ) {

			if ( texture ) {

				disposed.push( texture ); texture.dispose();

			}

		}

	}
	const cache = new Cache();
	const o = {
		isReady: ! metadataPending, isPlanarProjection: ! cartographic, frame: cartographic ? null : new Matrix4(),
		projection: cartographic ? new ProjectionScheme( 'EPSG:4326' ) : undefined,
		aspectRatio: 1, color: new Color( 1, 1, 1 ), opacity: 1, alphaMask: false, alphaInvert: false,
		init: () => metadata.then( () => {

			o.isReady = true;

		} ),
		whenReady: () => metadata, setResolution() {}, hasContent: () => true, shouldSplit: () => split,
		lockTexture: range => cache.lock( ...range ),
		lockTextureSafe: range => cache.lock( ...range ),
		getTexture: range => cache.get( ...range ),
		releaseTexture: range => cache.release( ...range ), setRegionVisible() {},
		count: range => cache.cache[ range.join( '_' ) ]?.count || 0,
		cache, disposed,
		finish( i ) {

			const tex = new DataTexture( new Uint8Array( i === 0 ? [ 255, 0, 0, 255 ] : [ 0, 255, 0, 255 ] ), 1, 1 );
			requests[ i ].texture = tex; requests[ i ].resolve( tex ); return tex;

		},
		ready, requests,
	};
	return o;

}

function fixture( overlays, enableTileSplitting = false ) {

	const tiles = new TilesRenderer();
	const plugin = new ImageOverlayPlugin( { loadOnVisible: true, enableTileSplitting, overlays } );
	plugin.init( tiles );
	const records = [];
	function model( size = 1, center = 0.5, parent = null, region = null ) {

		const scene = new Group();
		const mesh = new Mesh( new PlaneGeometry( size, size ).translate( center, center, 0.5 ), new MeshBasicMaterial() );
		if ( region ) {

			const [ west, south, east, north ] = region;
			const points = [[ west, south ], [ east, south ], [ west, north ], [ east, north ]];
			const xyz = points.flatMap( ( [ lon, lat ] ) => [ ...tiles.ellipsoid.getCartographicToPosition( lat, lon, 0, new Vector3() ) ] );
			const geometry = new BufferGeometry();
			geometry.setAttribute( 'position', new Float32BufferAttribute( xyz, 3 ) );
			geometry.setIndex( [ 0, 1, 2, 2, 1, 3 ] );
			mesh.geometry.dispose(); mesh.geometry = geometry;

		}

		scene.add( mesh );
		const tile = { parent, boundingVolume: region ? { region } : { sphere: [ center, center, 0.5, size ] }, children: [], refine: 'REPLACE', geometricError: 1,
			engineData: { transformInverse: new Matrix4() },
			internal: { renderer: tiles, virtualChildCount: 0, depth: parent ? 1 : 0 } };
		if ( parent ) parent.children.push( tile );
		const r = { scene, mesh, tile };
		records.push( r ); return r;

	}

	function show( r, visible ) {

		if ( visible ) tiles.visibleTiles.add( r.tile ); else tiles.visibleTiles.delete( r.tile );
		tiles.dispatchEvent( { type: 'tile-visibility-change', tile: r.tile, visible } );

	}

	const texture = r => plugin.meshParams.get( r.mesh ).layerMaps.value[ 0 ];
	const state = ( r, o ) => plugin.overlayInfo.get( o ).tileInfo.get( r.tile ).deferredState;
	async function cleanup() {

		for ( const o of overlays ) {

			o.ready(); for ( const req of o.requests ) req.resolve( req.texture );

		}

		for ( const r of records.reverse() ) {

			if ( tiles.visibleTiles.has( r.tile ) ) show( r, false );
			plugin.disposeTile( r.tile ); tiles.resourceTracker.releaseAll( r.tile );
			r.mesh.geometry.dispose(); r.mesh.material.dispose();

		}

		plugin.dispose();
		for ( const o of overlays ) for ( const req of o.requests ) req.texture?.dispose();
		await new Promise( r => setTimeout( r, 0 ) );

	}

	return { tiles, plugin, model, show, texture, state, load: r => plugin.processTileModel( r.scene, r.tile ), cleanup };

}

async function parentChild() {

	const o = source(), f = fixture( [ o ] );
	const parent = f.model(), child = f.model( 0.5, 0.25, parent.tile );
	await f.load( parent ); f.show( parent, true );
	await vi.waitFor( () => expect( o.requests ).toHaveLength( 1 ) );
	const parentTexture = o.finish( 0 );
	await vi.waitFor( () => expect( f.texture( parent ) ).toBe( parentTexture ) );
	await f.load( child ); f.show( child, true );
	await vi.waitFor( () => expect( o.requests ).toHaveLength( 2 ) );
	expect( o.requests[ 0 ].range ).not.toEqual( o.requests[ 1 ].range );
	expect( f.state( child, o ) ).toBe( 'pending' );
	f.show( parent, false );
	return { o, f, parent, child, parentTexture };

}

describe( 'issue 1622 fallback and progress release gates', () => {

	it( 'control: after child imagery arrives it replaces the pending state with its exact texture', async () => {

		const { o, f, child, parentTexture } = await parentChild();
		try {

			const exact = o.finish( 1 );
			await vi.waitFor( () => expect( f.texture( child ) ).toBe( exact ) );
			expect( exact ).not.toBe( parentTexture );
			expect( f.state( child, o ) ).toBe( 'done' );
			expect( o.count( o.requests[ 0 ].range ) ).toBe( 1 );
			const uv = Array.from( child.mesh.geometry.getAttribute( 'layer_uv_0' ).array );
			expect( Math.max( ...uv.filter( ( _, i )=>i % 3 === 0 ) ) ).toBeCloseTo( 1 );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'GATE fallback: visible child must have imagery while exact child response is held', async () => {

		const { o, f, parent, child, parentTexture } = await parentChild();
		try {

			console.log( 'FALLBACK_OBSERVED', JSON.stringify( { parentReady: f.texture( parent ) === parentTexture,
				childPending: f.state( child, o ), childTexture: f.texture( child )?.uuid ?? null,
				childLayerExists: child.mesh.material.defines.LAYER_0_EXISTS, requests: o.requests.map( r=>r.range ) } ) );
			expect( f.texture( child ) ).toBe( parentTexture );
			expect( o.count( o.requests[ 0 ].range ) ).toBe( 2 );
			const uv = Array.from( child.mesh.geometry.getAttribute( 'layer_uv_0' ).array );
			expect( Math.min( ...uv.filter( ( _, i )=>i % 3 === 0 ) ) ).toBeCloseTo( 0 );
			expect( Math.max( ...uv.filter( ( _, i )=>i % 3 === 0 ) ) ).toBeCloseTo( 0.5 );
			expect( Math.max( ...uv.filter( ( _, i )=>i % 3 === 1 ) ) ).toBeCloseTo( 0.5 );
			expect( child.mesh.material.defines.LAYER_0_EXISTS ).toBe( 1 );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'GATE progress: geometry-only 100% must not be interpreted as combined completion during pending imagery', async () => {

		const { o, f, child } = await parentChild();
		try {

			const { tiles } = f;
			// Geometry is settled in this lifecycle fixture. No private stats are mutated.
			console.log( 'PROGRESS_OBSERVED', JSON.stringify( { loadProgress: tiles.loadProgress,
				geometryStats: { queued: tiles.stats.queued, downloading: tiles.stats.downloading, parsing: tiles.stats.parsing },
				childOverlayState: f.state( child, o ) } ) );
			expect( tiles.loadProgress ).toBe( 1 );
			expect( f.plugin.overlayLoadProgress ).toEqual( { total: 1, loaded: 0, noCoverage: 0, pending: 1, failed: 0, fallback: 1, percent: 0 } );
			const exact = o.finish( 1 ); await vi.waitFor( ()=>expect( f.texture( child ) ).toBe( exact ) );
			expect( f.plugin.overlayLoadProgress ).toEqual( { total: 1, loaded: 1, noCoverage: 0, pending: 0, failed: 0, fallback: 0, percent: 100 } );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'control: actual virtual children created and removed with another source metadata pending', async () => {

		const o = source( { split: true } ), pending = source( { metadataPending: true } ), f = fixture( [ o, pending ], true );
		const p = f.model();
		try {

			await f.load( p ); f.show( p, true );
			await vi.waitFor( () => expect( o.requests ).toHaveLength( 1 ) );
			o.finish( 0 );
			await vi.waitFor( () => expect( p.tile.internal.virtualChildCount ).toBeGreaterThan( 0 ) );
			const created = p.tile.internal.virtualChildCount;
			expect( f.state( p, pending ) ).toBe( 'pending' );
			f.show( p, false );
			await f.plugin.resetVirtualChildren( true );
			console.log( 'SPLIT_OBSERVED', JSON.stringify( { created, remaining: p.tile.internal.virtualChildCount, children: p.tile.children.length, unrelatedMetadataReady: pending.isReady } ) );
			expect( p.tile.internal.virtualChildCount ).toBe( 0 );
			expect( p.tile.children ).toHaveLength( 0 );
			expect( pending.isReady ).toBe( false );

		} finally {

			await f.cleanup();

		}

	} );

} );

describe( 'fallback ownership and projection boundary controls', ()=>{

	it( 'parent eviction does not dispose borrowed texture; cull releases it; exact child still completes', async()=>{

		const { o, f, parent, child, parentTexture } = await parentChild();
		try {

			const range = o.requests[ 0 ].range;
			expect( o.count( range ) ).toBe( 2 );
			f.plugin.disposeTile( parent.tile ); f.tiles.resourceTracker.releaseAll( parent.tile );
			await new Promise( r=>setTimeout( r, 0 ) );
			expect( o.count( range ) ).toBe( 1 ); expect( o.disposed ).not.toContain( parentTexture );
			expect( f.texture( child ) ).toBe( parentTexture );
			f.show( child, false );
			expect( f.texture( child ) ).toBeNull(); expect( o.count( range ) ).toBe( 0 );
			expect( f.plugin.overlayLoadProgress.total ).toBe( 0 );
			await vi.waitFor( ()=>expect( o.disposed ).toContain( parentTexture ) );
			f.show( child, true );
			expect( f.texture( child ) ).toBeNull();
			const exact = o.finish( 1 ); await vi.waitFor( ()=>expect( f.texture( child ) ).toBe( exact ) );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'child cull/reappear reacquires exactly once; disposal releases borrow', async()=>{

		const { o, f, child, parentTexture } = await parentChild();
		try {

			const range = o.requests[ 0 ].range;
			f.show( child, false ); f.show( child, false ); expect( o.count( range ) ).toBe( 1 );
			f.show( child, true ); f.show( child, true ); expect( o.count( range ) ).toBe( 2 ); expect( f.texture( child ) ).toBe( parentTexture );
			f.show( child, false ); f.show( child, true ); expect( o.count( range ) ).toBe( 2 );
			f.plugin.disposeTile( child.tile ); expect( o.count( range ) ).toBe( 1 );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'partially outside parent bounds refuses fallback', async()=>{

		const o = source(), f = fixture( [ o ] ); const p = f.model(), c = f.model( 0.5, 0.9, p.tile );
		try {

			await f.load( p ); f.show( p, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 1 ) );
			const tex = o.finish( 0 ); await vi.waitFor( ()=>expect( f.texture( p ) ).toBe( tex ) );
			await f.load( c ); f.show( c, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 2 ) );
			expect( f.texture( c ) ).toBeNull(); expect( o.count( o.requests[ 0 ].range ) ).toBe( 1 );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'changed planar projection frame refuses fallback', async()=>{

		const o = source(), f = fixture( [ o ] ); const p = f.model(), c = f.model( 0.5, 0.25, p.tile );
		try {

			await f.load( p ); f.show( p, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 1 ) ); const tex = o.finish( 0 ); await vi.waitFor( ()=>expect( f.texture( p ) ).toBe( tex ) );
			o.frame.makeTranslation( 0.1, 0.1, 0 );
			await f.load( c ); f.show( c, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 2 ) );
			expect( f.texture( c ) ).toBeNull(); expect( o.count( o.requests[ 0 ].range ) ).toBe( 1 );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'cartographic boundary: same EPSG:4326 frame samples correct projected subregion near longitude edge', async()=>{

		const o = source( { cartographic: true } ), f = fixture( [ o ] ); const p = f.model( 1, 0.5, null, [ 2.5, - 0.2, 3.1, 0.2, 0, 0 ] ), c = f.model( 0.5, 0.25, p.tile, [ 2.8, 0, 3.1, 0.2, 0, 0 ] );
		try {

			await f.load( p ); f.show( p, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 1 ) ); const tex = o.finish( 0 ); await vi.waitFor( ()=>expect( f.texture( p ) ).toBe( tex ) );
			await f.load( c ); f.show( c, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 2 ) );
			expect( f.texture( c ) ).toBe( tex );
			const uv = Array.from( c.mesh.geometry.getAttribute( 'layer_uv_0' ).array );
			expect( Math.min( ...uv.filter( ( _, i )=>i % 3 === 0 ) ) ).toBeCloseTo( 0.5, 4 );
			expect( Math.max( ...uv.filter( ( _, i )=>i % 3 === 0 ) ) ).toBeCloseTo( 1, 4 );
			expect( Math.min( ...uv.filter( ( _, i )=>i % 3 === 1 ) ) ).toBeCloseTo( 0.5, 4 );
			expect( Math.max( ...uv.filter( ( _, i )=>i % 3 === 1 ) ) ).toBeCloseTo( 1, 4 );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'projection seam: ambiguous wrapping range refuses fallback', async()=>{

		const o = source( { cartographic: true } ), f = fixture( [ o ] ); const p = f.model( 1, 0.5, null, [ - 3.1, - 0.2, 3.1, 0.2, 0, 0 ] ), c = f.model( 0.5, 0.25, p.tile, [ 2.8, 0, 3.1, 0.2, 0, 0 ] );
		try {

			await f.load( p ); f.show( p, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 1 ) ); const tex = o.finish( 0 ); await vi.waitFor( ()=>expect( f.texture( p ) ).toBe( tex ) );
			await f.load( c ); f.show( c, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 2 ) );
			expect( f.texture( c ) ).toBeNull(); expect( o.count( o.requests[ 0 ].range ) ).toBe( 1 );

		} finally {

			await f.cleanup();

		}

	} );

} );

describe( 'final fallback failure controls', ()=>{

	it( 'retry after ancestor eviction synchronously clears released fallback before exact retry', async()=>{

		const { o, f, parent, child, parentTexture } = await parentChild();
		try {

			f.plugin.disposeTile( parent.tile ); f.tiles.resourceTracker.releaseAll( parent.tile );
			o.requests[ 1 ].reject( new Error( 'deliberate exact load failure' ) );
			await vi.waitFor( ()=>expect( f.state( child, o ) ).toBe( 'failed' ) );
			expect( f.texture( child ) ).toBe( parentTexture );
			f.plugin.resetFailedOverlays();
			expect( f.texture( child ) ).toBeNull();
			expect( o.count( o.requests[ 0 ].range ) ).toBe( 0 );
			await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 3 ) );
			const tex = o.finish( 2 ); await vi.waitFor( ()=>expect( f.texture( child ) ).toBe( tex ) );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'optional parent lock failure does not block exact child texture', async()=>{

		const o = source(), f = fixture( [ o ] ); const p = f.model(), c = f.model( .5, .25, p.tile );
		try {

			await f.load( p ); f.show( p, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 1 ) );
			const parent = o.finish( 0 ); await vi.waitFor( ()=>expect( f.texture( p ) ).toBe( parent ) );
			const lock = o.lockTexture; const range = o.requests[ 0 ].range;
			o.lockTexture = r=>{

				if ( r.every( ( v, i )=>v === range[ i ] ) ) throw new Error( 'optional borrow unavailable' ); return lock( r );

			};

			await f.load( c ); f.show( c, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 2 ) );
			expect( f.texture( c ) ).toBeNull(); expect( o.count( range ) ).toBe( 1 );
			const exact = o.finish( 1 ); await vi.waitFor( ()=>expect( f.texture( c ) ).toBe( exact ) );
			expect( f.plugin.overlayLoadProgress.failed ).toBe( 0 );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'switching a visible borrowed layer to alpha mask releases fallback on update', async()=>{

		const { o, f, child } = await parentChild();
		try {

			o.alphaMask = true;
			await f.plugin._onUpdateAfter();
			expect( f.texture( child ) ).toBeNull(); expect( o.count( o.requests[ 0 ].range ) ).toBe( 1 );
			expect( f.plugin.overlayLoadProgress.fallback ).toBe( 0 );
			const exact = o.finish( 1 ); await vi.waitFor( ()=>expect( f.texture( child ) ).toBe( exact ) );
			expect( child.mesh.material.defines.LAYER_0_ALPHA_MASK ).toBe( 1 );

		} finally {

			await f.cleanup();

		}

	} );
	it( 'alpha masks never borrow parent imagery', async()=>{

		const o = source(), f = fixture( [ o ] ); o.alphaMask = true; const p = f.model(), c = f.model( .5, .25, p.tile );
		try {

			await f.load( p ); f.show( p, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 1 ) ); const parent = o.finish( 0 ); await vi.waitFor( ()=>expect( f.texture( p ) ).toBe( parent ) );
			await f.load( c ); f.show( c, true ); await vi.waitFor( ()=>expect( o.requests ).toHaveLength( 2 ) );
			expect( f.texture( c ) ).toBeNull(); expect( o.count( o.requests[ 0 ].range ) ).toBe( 1 );
			const exact = o.finish( 1 ); await vi.waitFor( ()=>expect( f.texture( c ) ).toBe( exact ) );

		} finally {

			await f.cleanup();

		}

	} );

} );
