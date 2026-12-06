import { StructuralMetadata } from '../../src/three/plugins/gltf/metadata/classes/StructuralMetadata.js';
import { createTableMetadata } from './MetadataTestUtils.js';

describe( 'StructuralMetadata enums and 64 bit integers', () => {

	it( 'should return an empty string for unknown enum values.', () => {

		const metadata = createTableMetadata(
			{ kind: { type: 'ENUM', enumType: 'kind' } },
			{ kind: new Uint8Array( [ 0, 5 ] ) },
			{ kind: { valueType: 'UINT8', values: [ { name: 'A', value: 0 } ] } },
		);

		expect( metadata.getPropertyTableData( 0, 0 ).kind ).toBe( 'A' );
		expect( metadata.getPropertyTableData( 0, 1 ).kind ).toBe( '' );

	} );

	it( 'should read enums with 64 bit values.', () => {

		const metadata = createTableMetadata(
			{ kind: { type: 'ENUM', enumType: 'kind' } },
			{ kind: new BigInt64Array( [ 0n, 1n ] ) },
			{ kind: { valueType: 'INT64', values: [ { name: 'A', value: 0 }, { name: 'B', value: 1 } ] } },
		);

		expect( metadata.getPropertyTableData( 0, 1 ).kind ).toBe( 'B' );

	} );

	it( 'should resolve 64 bit "no data" and default values as BigInts.', () => {

		const metadata = createTableMetadata(
			{ value: { type: 'SCALAR', componentType: 'INT64', noData: 5, default: 7 } },
			{ value: new BigInt64Array( [ 5n, 3n ] ) },
		);

		expect( metadata.getPropertyTableData( 0, 0 ).value ).toBe( 7n );
		expect( metadata.getPropertyTableData( 0, 1 ).value ).toBe( 3n );

	} );

	it( 'should read variable length arrays and strings with 64 bit offsets.', () => {

		const definition = {
			schema: {
				classes: {
					test: {
						properties: {
							list: { type: 'SCALAR', componentType: 'UINT8', array: true },
							name: { type: 'STRING' },
						},
					},
				},
			},
			propertyTables: [ {
				class: 'test',
				count: 2,
				properties: {
					list: { values: 0, arrayOffsets: 1, arrayOffsetType: 'UINT64' },
					name: { values: 2, stringOffsets: 3, stringOffsetType: 'UINT64' },
				},
			} ],
		};

		const buffers = [
			new Uint8Array( [ 1, 2, 3 ] ).buffer,
			new BigUint64Array( [ 0n, 1n, 3n ] ).buffer,
			new TextEncoder().encode( 'ab' ).buffer,
			new BigUint64Array( [ 0n, 1n, 2n ] ).buffer,
		];

		const metadata = new StructuralMetadata( definition, [], buffers );
		expect( metadata.getPropertyTableData( 0, 1 ) ).toEqual( { list: [ 2, 3 ], name: 'b' } );

	} );

} );
