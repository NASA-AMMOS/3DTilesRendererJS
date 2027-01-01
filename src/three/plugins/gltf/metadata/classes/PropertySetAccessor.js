import { ClassProperty } from './ClassProperty.js';

export class PropertySetAccessor {

	constructor( definition, classes = Object.create( null ), enums = Object.create( null ), data = null ) {

		this.definition = definition;
		this.class = Object.hasOwn( classes, definition.class ) ? classes[ definition.class ] : null;
		this.className = definition.class;
		this.enums = enums;
		this.data = data;
		this.name = 'name' in definition ? definition.name : null;

		this.properties = null;

	}

	getPropertyNames() {

		return Object.keys( this.class.properties );

	}

	includesData( name ) {

		return Object.hasOwn( this.definition.properties, name );

	}

	dispose() {}

	_initProperties( propertyClass = ClassProperty ) {

		// class and property names come from the schema, so use a prototype-less object
		// to avoid "__proto__" writing to the prototype or inherited names resolving as properties
		const properties = Object.create( null );
		const definitionProperties = this.definition.properties;
		for ( const key in this.class.properties ) {

			const accessorProperty = Object.hasOwn( definitionProperties, key ) ? definitionProperties[ key ] : null;
			properties[ key ] = new propertyClass( this.enums, this.class.properties[ key ], accessorProperty );

		}

		this.properties = properties;

	}

}
