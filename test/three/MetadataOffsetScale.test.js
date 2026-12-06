import { Vector3 } from 'three';
import { createTableMetadata } from './MetadataTestUtils.js';

describe( 'StructuralMetadata offset and scale', () => {

	it( 'should apply the offset and scale of each vector component and array element.', () => {

		const metadata = createTableMetadata(
			{
				vector: { type: 'VEC3', componentType: 'FLOAT32', offset: [ 1, 2, 3 ], scale: [ 2, 2, 2 ] },
				list: { type: 'SCALAR', componentType: 'FLOAT32', array: true, count: 2, offset: [ 10, 20 ] },
			},
			{
				vector: new Float32Array( [ 1, 1, 1, 0, 0, 0 ] ),
				list: new Float32Array( [ 1, 2, 0, 0 ] ),
			},
		);

		const data = metadata.getPropertyTableData( 0, 0 );
		expect( data.vector ).toEqual( new Vector3( 3, 4, 5 ) );
		expect( data.list ).toEqual( [ 11, 22 ] );

	} );

} );
