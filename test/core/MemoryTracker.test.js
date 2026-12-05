import { MemoryTracker } from '../../src/core/renderer/utilities/MemoryTracker.js';

describe( 'MemoryTracker', () => {

	it( 'should count shared resources once and total them per label.', () => {

		const tracker = new MemoryTracker();
		const ownerA = {};
		const ownerB = {};
		const geometry = {};
		const texture = {};

		tracker.add( ownerA, geometry, 4, 'geometry' );
		tracker.add( ownerA, texture, 10, 'texture' );
		tracker.add( ownerB, texture, 10, 'texture' );

		expect( tracker.total ).toEqual( 14 );
		expect( tracker.labels ).toEqual( { geometry: 4, texture: 10 } );
		expect( tracker.getRemovedBytes( ownerA ) ).toEqual( 4 );
		expect( tracker.getRemovedBytes( ownerB ) ).toEqual( 0 );

		tracker.remove( ownerA );
		expect( tracker.total ).toEqual( 10 );
		expect( tracker.labels ).toEqual( { geometry: 0, texture: 10 } );
		expect( tracker.getRemovedBytes( ownerB ) ).toEqual( 10 );

		tracker.remove( ownerB, texture );
		expect( tracker.total ).toEqual( 0 );
		expect( tracker.owners.size ).toEqual( 0 );

	} );

} );
