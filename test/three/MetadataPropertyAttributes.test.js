import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Vector2 } from 'three';
import { StructuralMetadata } from '../../src/three/plugins/gltf/metadata/classes/StructuralMetadata.js';

// creates structural metadata with a property attribute for each of the given class properties,
// read from the attribute with the property name prefixed with an underscore
function createAttributeMetadata( classProperties, geometry ) {

	const attributeProperties = {};
	for ( const name in classProperties ) {

		attributeProperties[ name ] = { attribute: `_${ name.toUpperCase() }` };

	}

	const definition = {
		schema: { classes: { test: { properties: classProperties } } },
		propertyAttributes: [ { class: 'test', properties: attributeProperties } ],
	};

	return new StructuralMetadata( definition, [], [], { propertyAttributes: [ 0 ] }, { geometry } );

}

describe( 'StructuralMetadata property attributes', () => {

	it( 'should read matrix values and throw for ids outside of the attribute.', () => {

		const geometry = new BufferGeometry();
		geometry.setAttribute( '_matrix', new BufferAttribute( new Float32Array( [ 1, 2, 3, 4 ] ), 4 ) );

		const metadata = createAttributeMetadata( { matrix: { type: 'MAT2', componentType: 'FLOAT32' } }, geometry );
		expect( metadata.getPropertyAttributeData( 0 )[ 0 ].matrix.elements ).toEqual( [ 1, 2, 3, 4 ] );
		expect( () => metadata.getPropertyAttributeData( 1 ) ).toThrow();

	} );

	it( 'should preserve properties named "__proto__" in property attributes.', () => {

		const geometry = new BufferGeometry();
		geometry.setAttribute( '_proto', new BufferAttribute( new Uint8Array( [ 7 ] ), 1 ) );
		geometry.setAttribute( '_value', new BufferAttribute( new Uint8Array( [ 3 ] ), 1 ) );

		const schema = JSON.parse( '{"classes":{"test":{"properties":{"__proto__":{"type":"SCALAR","componentType":"UINT8"},"value":{"type":"SCALAR","componentType":"UINT8"}}}}}' );
		const attributeProperties = JSON.parse( '{"__proto__":{"attribute":"_proto"},"value":{"attribute":"_value"}}' );
		const definition = {
			schema,
			propertyAttributes: [ { class: 'test', properties: attributeProperties } ],
		};
		const metadata = new StructuralMetadata( definition, [], [], { propertyAttributes: [ 0 ] }, { geometry } );

		const data = metadata.getPropertyAttributeData( 0 )[ 0 ];
		expect( Object.getPrototypeOf( data ) ).toBe( null );
		expect( Object.prototype.hasOwnProperty.call( data, '__proto__' ) ).toBe( true );
		expect( data[ '__proto__' ] ).toBe( 7 );
		expect( data.value ).toBe( 3 );

	} );

	it( 'should normalize the values of normalized attributes once.', () => {

		const geometry = new BufferGeometry();
		geometry.setAttribute( '_value', new BufferAttribute( new Uint8Array( [ 255 ] ), 1, true ) );

		const interleaved = new InterleavedBuffer( new Uint8Array( [ 0, 0, 255, 0 ] ), 4 );
		geometry.setAttribute( '_vector', new InterleavedBufferAttribute( interleaved, 2, 1, true ) );

		const metadata = createAttributeMetadata( {
			value: { type: 'SCALAR', componentType: 'UINT8', normalized: true },
			vector: { type: 'VEC2', componentType: 'UINT8', normalized: true },
		}, geometry );

		const data = metadata.getPropertyAttributeData( 0 )[ 0 ];
		expect( data.value ).toBe( 1 );
		expect( data.vector ).toEqual( new Vector2( 0, 1 ) );

	} );

} );
