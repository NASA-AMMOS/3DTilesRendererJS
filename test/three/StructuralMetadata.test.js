import { FileLoader, Group, Object3D, Vector3 } from 'three';
import { GLTFStructuralMetadataExtension } from '../../src/three/plugins/gltf/GLTFStructuralMetadataExtension.js';
import { GLTFMeshFeaturesExtension } from '../../src/three/plugins/gltf/GLTFMeshFeaturesExtension.js';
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

	it( 'should include data for falsy property values.', () => {

		const classes = { test: { properties: { value: { type: 'SCALAR', componentType: 'UINT8' } } } };
		const accessor = new PropertySetAccessor( { class: 'test', properties: { value: 0 } }, classes );
		expect( accessor.includesData( 'value' ) ).toBe( true );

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

		// returns a parser for a glTF with the given root extensions and a node without a mesh
		function createParser( extensions ) {

			const node = new Object3D();
			const scene = new Group();
			scene.add( node );

			const parser = {
				json: { extensionsUsed: Object.keys( extensions ), extensions },
				options: { path: '', requestHeader: {} },
				associations: new Map( [[ node, { nodes: 0 } ]] ),
			};

			return { parser, scene };

		}

		it( 'should load a relative schema uri for glTF files without meshes.', async () => {

			const schema = { classes: {} };
			const loadAsync = vi.spyOn( FileLoader.prototype, 'loadAsync' ).mockImplementation( () => Promise.resolve( schema ) );

			const { parser, scene } = createParser( { EXT_structural_metadata: { schemaUri: 'schema.json' } } );
			await new GLTFStructuralMetadataExtension( parser ).afterRoot( { scene, parser } );

			expect( loadAsync ).toHaveBeenCalledWith( 'schema.json' );
			expect( scene.userData.structuralMetadata.schema ).toBe( schema );

		} );

		it( 'should load mesh features for glTF files without meshes.', async () => {

			const { parser, scene } = createParser( { EXT_mesh_features: {} } );
			await expect( new GLTFMeshFeaturesExtension( parser ).afterRoot( { scene, parser } ) ).resolves.toBeUndefined();

		} );

	} );

} );
