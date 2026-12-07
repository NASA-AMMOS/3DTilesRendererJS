import { ResourceTrackerBase } from '../../src/core/renderer/utilities/ResourceTrackerBase.js';

function createResource( bytes = 0 ) {

	return {
		bytes,
		disposed: 0,
		dispose() {

			this.disposed ++;

		},
	};

}

class TestTracker extends ResourceTrackerBase {

	getResourceBytes( resource ) {

		return resource.bytes;

	}

}

describe( 'ResourceTrackerBase', () => {

	it( 'should dispose a resource once no owner holds it.', () => {

		const tracker = new TestTracker();
		const resource = createResource();
		const A = {};
		const B = {};

		tracker.track( A, resource );
		tracker.track( B, resource );

		tracker.release( A, resource );
		expect( resource.disposed ).toEqual( 0 );

		tracker.releaseAll( B );
		expect( resource.disposed ).toEqual( 1 );

	} );

	it( 'should count a resource tracked twice by one owner once.', () => {

		const tracker = new TestTracker();
		const resource = createResource( 10 );
		const A = {};

		tracker.track( A, resource );
		tracker.track( A, resource );
		expect( tracker.getBytes( A ) ).toEqual( 10 );

		tracker.release( A, resource );
		expect( resource.disposed ).toEqual( 1 );

	} );

	it( 'should ignore releasing untracked resources and owners.', () => {

		const tracker = new TestTracker();
		const resource = createResource();
		const A = {};

		tracker.track( A, resource );
		tracker.release( {}, resource );
		tracker.releaseAll( {} );
		tracker.releaseAll( A );
		tracker.releaseAll( A );

		expect( resource.disposed ).toEqual( 1 );

	} );

	it( 'should sum the bytes of the resources an owner holds.', () => {

		const tracker = new TestTracker();
		const shared = createResource( 10 );
		const A = {};
		const B = {};

		tracker.track( A, shared );
		tracker.track( A, createResource( 5 ) );
		tracker.track( B, shared );

		expect( tracker.getBytes( A ) ).toEqual( 15 );
		expect( tracker.getBytes( B ) ).toEqual( 10 );

		tracker.releaseAll( A );
		expect( tracker.getBytes( A ) ).toEqual( 0 );
		expect( tracker.getBytes( B ) ).toEqual( 10 );

	} );

} );
