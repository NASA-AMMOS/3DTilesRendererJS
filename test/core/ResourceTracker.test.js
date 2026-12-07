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

} );
