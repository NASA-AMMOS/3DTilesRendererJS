import { BufferAttribute, FileLoader, Group, Vector3 } from 'three';
import { GLTFStructuralMetadataExtension } from '../../src/three/plugins/gltf/GLTFStructuralMetadataExtension.js';
import { StructuralMetadata } from '../../src/three/plugins/gltf/metadata/classes/StructuralMetadata.js';
import { MeshFeatures } from '../../src/three/plugins/gltf/metadata/classes/MeshFeatures.js';
import { PropertySetAccessor } from '../../src/three/plugins/gltf/metadata/classes/PropertySetAccessor.js';
import { TextureReadUtility } from '../../src/three/plugins/gltf/metadata/utilities/TextureReadUtility.js';
import { createTableMetadata, createGeometry } from './MetadataTestUtils.js';

describe( 'StructuralMetadata', () => {

	afterEach( () => {

		vi.restoreAllMocks();

	} );

	it( 'should normalize INT16 values.', () => {

		const metadata = createTableMetadata(
			{ value: { type: 'SCALAR', componentType: 'INT16', normalized: true } },
			{ value: new Int16Array( [ 16384, - 32767 ] ) },
		);

		expect( metadata.getPropertyTableData( 0, 0 ).value ).toBeCloseTo( 16384 / 32767 );
		expect( metadata.getPropertyTableData( 0, 1 ).value ).toBe( - 1 );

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

	it( 'should include data for falsy property values.', () => {

		const classes = { test: { properties: { value: { type: 'SCALAR', componentType: 'UINT8' } } } };
		const accessor = new PropertySetAccessor( { class: 'test', properties: { value: 0 } }, classes );
		expect( accessor.includesData( 'value' ) ).toBe( true );

	} );

	it( 'should read property table data named "__proto__" without changing the result prototype.', () => {

		const { schema, propertyTables } = JSON.parse( `{
			"schema": { "classes": { "test": { "properties": {
				"__proto__": { "type": "SCALAR", "componentType": "UINT8" },
				"toString": { "type": "STRING" }
			} } } },
			"propertyTables": [ { "class": "test", "count": 2, "properties": {
				"__proto__": { "values": 0 }
			} } ]
		}` );
		const metadata = new StructuralMetadata( { schema, propertyTables }, [], [ new Uint8Array( [ 7, 9 ] ).buffer ] );

		const result = metadata.getPropertyTableData( 0, 0 );
		expect( Object.getPrototypeOf( result ) ).toBe( null );
		expect( Object.hasOwn( result, '__proto__' ) ).toBe( true );
		expect( result[ '__proto__' ] ).toBe( 7 );
		expect( result.toString ).toBe( '' );

	} );

	it( 'should read property texture data named "__proto__" without changing the result prototype.', () => {

		vi.spyOn( TextureReadUtility, 'increaseSizeTo' ).mockImplementation( () => {} );
		vi.spyOn( TextureReadUtility, 'renderPixelToTarget' ).mockImplementation( () => {} );
		vi.spyOn( TextureReadUtility, 'readData' ).mockImplementation( buffer => buffer.set( [ 7, 0, 0, 0 ] ) );

		const { schema, propertyTextures } = JSON.parse( `{
			"schema": { "classes": { "test": { "properties": {
				"__proto__": { "type": "SCALAR", "componentType": "UINT8" }
			} } } },
			"propertyTextures": [ { "class": "test", "properties": {
				"__proto__": { "index": 0 }
			} } ]
		}` );
		const texture = { image: { width: 1, height: 1 } };
		const metadata = new StructuralMetadata( { schema, propertyTextures }, [ texture ], [], { propertyTextures: [ 0 ] }, { geometry: createGeometry() } );

		const [ result ] = metadata.getPropertyTextureData( 0, new Vector3( 1, 0, 0 ) );
		expect( Object.getPrototypeOf( result ) ).toBe( null );
		expect( Object.hasOwn( result, '__proto__' ) ).toBe( true );
		expect( result[ '__proto__' ] ).toBe( 7 );

	} );

	it( 'should read property attribute data named "__proto__" without changing the result prototype.', () => {

		const { schema, propertyAttributes } = JSON.parse( `{
			"schema": { "classes": { "test": { "properties": {
				"__proto__": { "type": "SCALAR", "componentType": "UINT8" }
			} } } },
			"propertyAttributes": [ { "class": "test", "properties": {
				"__proto__": { "attribute": "_PROTO__" }
			} } ]
		}` );
		const geometry = createGeometry();
		geometry.setAttribute( '_proto__', new BufferAttribute( new Uint8Array( [ 7, 9, 0 ] ), 1 ) );
		const metadata = new StructuralMetadata( { schema, propertyAttributes }, [], [], { propertyAttributes: [ 0 ] }, { geometry } );

		const [ result ] = metadata.getPropertyAttributeData( 0 );
		expect( Object.getPrototypeOf( result ) ).toBe( null );
		expect( Object.hasOwn( result, '__proto__' ) ).toBe( true );
		expect( result[ '__proto__' ] ).toBe( 7 );

	} );

	describe( 'textures', () => {

		beforeEach( () => {

			vi.spyOn( TextureReadUtility, 'increaseSizeTo' ).mockImplementation( () => {} );
			vi.spyOn( TextureReadUtility, 'renderPixelToTarget' ).mockImplementation( () => {} );

		} );

		it( 'should return the default values of properties missing from the property texture.', () => {

			vi.spyOn( TextureReadUtility, 'readData' ).mockImplementation( () => {} );

			const definition = {
				schema: { classes: { test: { properties: { vector: { type: 'VEC3', componentType: 'UINT8' } } } } },
				propertyTextures: [ { class: 'test', properties: {} } ],
			};

			const metadata = new StructuralMetadata( definition, [], [], { propertyTextures: [ 0 ] }, { geometry: createGeometry() } );
			expect( metadata.getPropertyTextureData( 0, new Vector3( 1, 0, 0 ) )[ 0 ].vector ).toEqual( new Vector3() );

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

	describe( 'glTF extensions', () => {

		it( 'should load a relative schema uri when the glTF has no base path.', async () => {

			const schema = { classes: {} };
			const loadAsync = vi.spyOn( FileLoader.prototype, 'loadAsync' ).mockImplementation( () => Promise.resolve( schema ) );

			const scene = new Group();
			const parser = {
				json: {
					extensionsUsed: [ 'EXT_structural_metadata' ],
					extensions: { EXT_structural_metadata: { schemaUri: 'schema.json' } },
				},
				options: { path: '', requestHeader: {} },
				associations: new Map(),
			};

			await new GLTFStructuralMetadataExtension( parser ).afterRoot( { scene, parser } );

			expect( loadAsync ).toHaveBeenCalledWith( 'schema.json' );
			expect( scene.userData.structuralMetadata.schema ).toBe( schema );

		} );

	} );

} );
