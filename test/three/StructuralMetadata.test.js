import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { StructuralMetadata } from '../../src/three/plugins/gltf/metadata/classes/StructuralMetadata.js';
import { MeshFeatures } from '../../src/three/plugins/gltf/metadata/classes/MeshFeatures.js';
import { PropertySetAccessor } from '../../src/three/plugins/gltf/metadata/classes/PropertySetAccessor.js';
import { TextureReadUtility } from '../../src/three/plugins/gltf/metadata/utilities/TextureReadUtility.js';

// creates structural metadata with a two row property table of the given class properties, where
// each table column is a typed array of values
function createTableMetadata( classProperties, columns, enums = {} ) {

	const buffers = [];
	const tableProperties = {};
	for ( const name in columns ) {

		tableProperties[ name ] = { values: buffers.length };
		buffers.push( columns[ name ].buffer );

	}

	const definition = {
		schema: { enums, classes: { test: { properties: classProperties } } },
		propertyTables: [ { class: 'test', count: 2, properties: tableProperties } ],
	};

	return new StructuralMetadata( definition, [], buffers );

}

// creates a single triangle geometry with zeroed uvs
function createGeometry() {

	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new BufferAttribute( new Float32Array( 9 ), 3 ) );
	geometry.setAttribute( 'uv', new BufferAttribute( new Float32Array( 6 ), 2 ) );
	return geometry;

}

describe( 'StructuralMetadata', () => {

	describe( 'property tables', () => {

		it( 'should normalize INT16 values.', () => {

			const metadata = createTableMetadata(
				{ value: { type: 'SCALAR', componentType: 'INT16', normalized: true } },
				{ value: new Int16Array( [ 16384, - 32767 ] ) },
			);

			expect( metadata.getPropertyTableData( 0, 0 ).value ).toBeCloseTo( 16384 / 32767 );
			expect( metadata.getPropertyTableData( 0, 1 ).value ).toBe( - 1 );

		} );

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

		it( 'should return an empty string for unknown enum values.', () => {

			const metadata = createTableMetadata(
				{ kind: { type: 'ENUM', enumType: 'kind' } },
				{ kind: new Uint8Array( [ 0, 5 ] ) },
				{ kind: { valueType: 'UINT8', values: [ { name: 'A', value: 0 } ] } },
			);

			expect( metadata.getPropertyTableData( 0, 0 ).kind ).toBe( 'A' );
			expect( metadata.getPropertyTableData( 0, 1 ).kind ).toBe( '' );

		} );

	} );

	describe( 'property sets', () => {

		it( 'should include data for falsy property values.', () => {

			const classes = { test: { properties: { value: { type: 'SCALAR', componentType: 'UINT8' } } } };
			const accessor = new PropertySetAccessor( { class: 'test', properties: { value: 0 } }, classes );
			expect( accessor.includesData( 'value' ) ).toBe( true );

		} );

	} );

	describe( 'property attributes', () => {

		it( 'should read matrix values and throw for ids outside of the attribute.', () => {

			const geometry = new BufferGeometry();
			geometry.setAttribute( '_matrix', new BufferAttribute( new Float32Array( [ 1, 2, 3, 4 ] ), 4 ) );

			const definition = {
				schema: { classes: { test: { properties: { matrix: { type: 'MAT2', componentType: 'FLOAT32' } } } } },
				propertyAttributes: [ { class: 'test', properties: { matrix: { attribute: '_MATRIX' } } } ],
			};

			const metadata = new StructuralMetadata( definition, [], [], { propertyAttributes: [ 0 ] }, { geometry } );
			expect( metadata.getPropertyAttributeData( 0 )[ 0 ].matrix.elements ).toEqual( [ 1, 2, 3, 4 ] );
			expect( () => metadata.getPropertyAttributeData( 1 ) ).toThrow();

		} );

	} );

	describe( 'textures', () => {

		beforeEach( () => {

			vi.spyOn( TextureReadUtility, 'increaseSizeTo' ).mockImplementation( () => {} );
			vi.spyOn( TextureReadUtility, 'renderPixelToTarget' ).mockImplementation( () => {} );

		} );

		afterEach( () => {

			vi.restoreAllMocks();

		} );

		it( 'should return the default values of properties missing from the property texture.', () => {

			vi.spyOn( TextureReadUtility, 'readData' ).mockImplementation( () => {} );

			const definition = {
				schema: { classes: { test: { properties: { vector: { type: 'VEC3', componentType: 'UINT8', default: [ 1, 2, 3 ] } } } } },
				propertyTextures: [ { class: 'test', properties: {} } ],
			};

			const metadata = new StructuralMetadata( definition, [], [], { propertyTextures: [ 0 ] }, { geometry: createGeometry() } );
			expect( metadata.getPropertyTextureData( 0, new Vector3( 1, 0, 0 ) )[ 0 ].vector ).toEqual( new Vector3( 1, 2, 3 ) );

		} );

		it( 'should read property textures that use the default texture coordinate set.', () => {

			vi.spyOn( TextureReadUtility, 'readData' ).mockImplementation( buffer => buffer.set( [ 7, 0, 0, 0 ] ) );

			const definition = {
				schema: { classes: { test: { properties: { value: { type: 'SCALAR', componentType: 'UINT8' } } } } },
				propertyTextures: [ { class: 'test', properties: { value: { index: 0 } } } ],
			};

			const texture = { image: { width: 1, height: 1 } };
			const metadata = new StructuralMetadata( definition, [ texture ], [], { propertyTextures: [ 0 ] }, { geometry: createGeometry() } );
			expect( metadata.getPropertyTextureData( 0, new Vector3( 1, 0, 0 ) )[ 0 ].value ).toBe( 7 );

		} );

		it( 'should not keep bytes from other feature ids when reading feature id textures.', () => {

			vi.spyOn( TextureReadUtility, 'readData' ).mockImplementation( buffer => buffer.set( [ 255, 255, 0, 0, 3, 255, 0, 0 ] ) );

			const texture = { image: { width: 1, height: 1 } };
			const features = new MeshFeatures( createGeometry(), [ texture ], {
				featureIds: [
					{ featureCount: 1, texture: { index: 0, channels: [ 0, 1 ] } },
					{ featureCount: 1, texture: { index: 0, channels: [ 0 ] } },
				],
			} );

			expect( features.getFeatures( 0, new Vector3( 1, 0, 0 ) ) ).toEqual( [ 65535, 3 ] );

		} );

	} );

} );
