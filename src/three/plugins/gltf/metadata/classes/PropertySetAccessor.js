import { ClassProperty } from './ClassProperty.js';

export class PropertySetAccessor {

	constructor( definition, classes = {}, enums = {}, data = null ) {

		this.definition = definition;
		this.class = Object.prototype.hasOwnProperty.call( classes, definition.class ) ? classes[ definition.class ] : null;
		this.className = definition.class;
		this.enums = enums;
		this.data = data;
		this.name = 'name' in definition ? definition.name : null;

		this.properties = null;

	}

	getPropertyNames() {

		return Object.keys( this.class?.properties || {} );

	}

	includesData( name ) {

		return Object.prototype.hasOwnProperty.call( this.definition.properties, name );

	}

	dispose() {}

	_initProperties( propertyClass = ClassProperty ) {

		const properties = Object.create( null );
		const classProperties = this.class?.properties || {};
		const definitionProperties = this.definition.properties || {};
		for ( const key in classProperties ) {

			const definitionProperty = Object.prototype.hasOwnProperty.call( definitionProperties, key )
				? definitionProperties[ key ]
				: null;
			properties[ key ] = new propertyClass( this.enums, classProperties[ key ], definitionProperty );

		}

		this.properties = properties;

	}

}
