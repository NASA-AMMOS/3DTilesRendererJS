import { Vector3 } from 'three';
import { createTableMetadata } from './MetadataTestUtils.js';

describe( 'StructuralMetadata "no data" and default values', () => {

	it( 'should return the default values of properties missing from the table.', () => {

		const metadata = createTableMetadata(
			{
				present: { type: 'SCALAR', componentType: 'UINT8' },
				vector: { type: 'VEC3', componentType: 'FLOAT32', default: [ 1, 2, 3 ] },
				list: { type: 'SCALAR', componentType: 'FLOAT32', array: true, count: 2, default: [ 4, 5 ] },
			},
			{ present: new Uint8Array( [ 0, 0 ] ) },
		);

		const data = metadata.getPropertyTableData( 0, 0 );
		expect( data.vector ).toEqual( new Vector3( 1, 2, 3 ) );
		expect( data.list ).toEqual( [ 4, 5 ] );

	} );

	it( 'should compare "no data" against the raw value and not scale the default value.', () => {

		const metadata = createTableMetadata(
			{ value: { type: 'SCALAR', componentType: 'UINT8', normalized: true, offset: 1, noData: 255, default: 0.5 } },
			{ value: new Uint8Array( [ 255, 0 ] ) },
		);

		expect( metadata.getPropertyTableData( 0, 0 ).value ).toBe( 0.5 );
		expect( metadata.getPropertyTableData( 0, 1 ).value ).toBe( 1 );

	} );

	it( 'should compare "no data" against the full array value.', () => {

		const metadata = createTableMetadata(
			{ list: { type: 'SCALAR', componentType: 'UINT8', array: true, count: 2, noData: [ 0, 0 ], default: [ 7, 8 ] } },
			{ list: new Uint8Array( [ 0, 0, 0, 3 ] ) },
		);

		expect( metadata.getPropertyTableData( 0, 0 ).list ).toEqual( [ 7, 8 ] );
		expect( metadata.getPropertyTableData( 0, 1 ).list ).toEqual( [ 0, 3 ] );

	} );

} );
