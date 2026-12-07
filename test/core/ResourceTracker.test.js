import { ResourceTracker } from '../../src/core/renderer/utilities/ResourceTracker.js';

function createResource( bytes = 0, label = null ) {

	const resource = { disposed: 0 };
	const options = {
		label,
		bytes,
		dispose: r => r.disposed ++,
	};

	return { resource, options };

}

describe( 'ResourceTracker', () => {

	it( 'should dispose a resource once no owner holds it.', () => {

		const tracker = new ResourceTracker();
		const { resource, options } = createResource();
		const A = {};
		const B = {};

		tracker.track( A, resource, options );
		tracker.track( B, resource, options );

		tracker.release( A, resource );
		expect( resource.disposed ).toEqual( 0 );

		tracker.releaseAll( B );
		expect( resource.disposed ).toEqual( 1 );

	} );

	it( 'should count a resource tracked twice by one owner once.', () => {

		const tracker = new ResourceTracker();
		const { resource, options } = createResource( 10 );
		const A = {};

		tracker.track( A, resource, options );
		tracker.track( A, resource, options );
		expect( tracker.getBytes( A ) ).toEqual( 10 );

		tracker.release( A, resource );
		expect( resource.disposed ).toEqual( 1 );

	} );

	it( 'should ignore releasing untracked resources and owners.', () => {

		const tracker = new ResourceTracker();
		const { resource, options } = createResource();
		const A = {};

		tracker.track( A, resource, options );
		tracker.release( {}, resource );
		tracker.releaseAll( {} );
		tracker.releaseAll( A );
		tracker.releaseAll( A );

		expect( resource.disposed ).toEqual( 1 );

	} );

	it( 'should allow resources without a dispose callback.', () => {

		const tracker = new ResourceTracker();
		const A = {};

		tracker.track( A, {}, { bytes: 5 } );
		expect( tracker.getBytes( A ) ).toEqual( 5 );
		expect( () => tracker.releaseAll( A ) ).not.toThrow();

	} );

	it( 'should sum the bytes of the resources an owner holds.', () => {

		const tracker = new ResourceTracker();
		const shared = createResource( 10 );
		const other = createResource( 5 );
		const A = {};
		const B = {};

		tracker.track( A, shared.resource, shared.options );
		tracker.track( A, other.resource, other.options );
		tracker.track( B, shared.resource, shared.options );

		expect( tracker.getBytes( A ) ).toEqual( 15 );
		expect( tracker.getBytes( B ) ).toEqual( 10 );

		tracker.releaseAll( A );
		expect( tracker.getBytes( A ) ).toEqual( 0 );
		expect( tracker.getBytes( B ) ).toEqual( 10 );

	} );

	it( 'should sum the bytes by label, counting shared resources once.', () => {

		const tracker = new ResourceTracker();
		const geometry = createResource( 10, 'geometry' );
		const texture = createResource( 4, 'texture' );
		const A = {};
		const B = {};

		tracker.track( A, geometry.resource, geometry.options );
		tracker.track( B, geometry.resource, geometry.options );
		tracker.track( A, texture.resource, texture.options );

		expect( tracker.getBytesByLabel() ).toEqual( { geometry: 10, texture: 4 } );

	} );

	it( 'should only count resources with the given label when one is passed.', () => {

		const tracker = new ResourceTracker();
		const geometry = createResource( 10, 'geometry' );
		const texture = createResource( 4, 'texture' );
		const A = {};

		tracker.track( A, geometry.resource, geometry.options );
		tracker.track( A, texture.resource, texture.options );

		expect( tracker.getBytes( A, 'geometry' ) ).toEqual( 10 );
		expect( tracker.getBytes( A, 'texture' ) ).toEqual( 4 );
		expect( tracker.getBytes( A, 'other' ) ).toEqual( 0 );
		expect( tracker.getBytes( A ) ).toEqual( 14 );

	} );

	it( 'should count the total bytes once per resource and remove them once no owner holds it.', () => {

		const tracker = new ResourceTracker();
		const shared = createResource( 10 );
		const A = {};
		const B = {};

		tracker.track( A, shared.resource, shared.options );
		tracker.track( B, shared.resource, shared.options );
		expect( tracker.getTotalBytes() ).toEqual( 10 );

		tracker.releaseAll( A );
		expect( tracker.getTotalBytes() ).toEqual( 10 );

		tracker.releaseAll( B );
		expect( tracker.getTotalBytes() ).toEqual( 0 );

	} );

	it( 'should keep the options from the first time a resource is tracked.', () => {

		const tracker = new ResourceTracker();
		const resource = { disposed: 0 };
		const A = {};
		const B = {};

		tracker.track( A, resource, { label: 'first', bytes: 10, dispose: r => r.disposed ++ } );
		tracker.track( B, resource, { label: 'second', bytes: 99, dispose: () => {} } );

		expect( tracker.getBytes( B ) ).toEqual( 10 );
		expect( tracker.getBytesByLabel() ).toEqual( { first: 10 } );

		tracker.releaseAll( A );
		tracker.releaseAll( B );
		expect( resource.disposed ).toEqual( 1 );

	} );

	it( 'should round byte sizes so the total matches the summed sizes.', () => {

		const tracker = new ResourceTracker();
		const owners = new Array( 16 ).fill().map( () => ( {} ) );

		// fractional sizes, like textures with mipmaps, tracked and released repeatedly
		for ( let round = 0; round < 60; round ++ ) {

			owners.forEach( ( owner, i ) => {

				tracker.releaseAll( owner );
				tracker.track( owner, {}, { bytes: 1e7 + 0.1 + ( ( round * 104729 + i * 1299709 ) % 1000 ) / 3 } );

			} );

		}

		let sum = 0;
		owners.forEach( owner => sum += tracker.getBytes( owner ) );

		expect( Number.isInteger( tracker.getTotalBytes() ) ).toEqual( true );
		expect( tracker.getTotalBytes() ).toEqual( sum );

		owners.forEach( owner => tracker.releaseAll( owner ) );
		expect( tracker.getTotalBytes() ).toEqual( 0 );

	} );

} );
