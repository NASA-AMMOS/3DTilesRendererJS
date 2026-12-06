import { BufferAttribute, BufferGeometry } from 'three';
import { StructuralMetadata } from '../../src/three/plugins/gltf/metadata/classes/StructuralMetadata.js';

// creates structural metadata with a two row property table of the given class properties, where
// each table column is a typed array of values
export function createTableMetadata( classProperties, columns, enums = {} ) {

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
export function createGeometry() {

	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new BufferAttribute( new Float32Array( 9 ), 3 ) );
	geometry.setAttribute( 'uv', new BufferAttribute( new Float32Array( 6 ), 2 ) );
	return geometry;

}
