import { Vector2, MathUtils, RepeatWrapping, MirroredRepeatWrapping } from 'three';

const _uv0 = /* @__PURE__ */ new Vector2();
const _uv1 = /* @__PURE__ */ new Vector2();
const _uv2 = /* @__PURE__ */ new Vector2();

// returns the uv attribute of the given index
export function getTextureCoordAttribute( geometry, index ) {

	if ( index === 0 ) {

		return geometry.getAttribute( 'uv' );

	} else {

		return geometry.getAttribute( `uv${ index }` );

	}

}

// returns the vertex indices associated with the triangle index
export function getTriangleVertexIndices( geometry, faceIndex, target = new Array( 3 ) ) {

	// get the attribute indices
	let i0 = 3 * faceIndex;
	let i1 = 3 * faceIndex + 1;
	let i2 = 3 * faceIndex + 2;
	if ( geometry.index ) {

		i0 = geometry.index.getX( i0 );
		i1 = geometry.index.getX( i1 );
		i2 = geometry.index.getX( i2 );

	}

	target[ 0 ] = i0;
	target[ 1 ] = i1;
	target[ 2 ] = i2;
	return target;

}

// takes a tex coord index, barycoord, vertex indices, and target to set
// sets target to the interpolated uv value
export function getTexCoord( geometry, texCoord, barycoord, indices, target ) {

	const [ i0, i1, i2 ] = indices;
	const attr = getTextureCoordAttribute( geometry, texCoord );
	_uv0.fromBufferAttribute( attr, i0 );
	_uv1.fromBufferAttribute( attr, i1 );
	_uv2.fromBufferAttribute( attr, i2 );

	target
		.set( 0, 0, 0 )
		.addScaledVector( _uv0, barycoord.x )
		.addScaledVector( _uv1, barycoord.y )
		.addScaledVector( _uv2, barycoord.z );

}

// returns the texture coordinate wrapped to the [0, 1] range based on the texture wrap mode
function wrapTexCoord( value, wrap ) {

	if ( wrap === RepeatWrapping ) {

		return value - Math.floor( value );

	} else if ( wrap === MirroredRepeatWrapping ) {

		const mirrored = value - 2 * Math.floor( value / 2 );
		return mirrored > 1 ? 2 - mirrored : mirrored;

	} else {

		return MathUtils.clamp( value, 0, 1 );

	}

}

// gets the x, y index of the pixel of the texture at the given uv coordinate
export function getTexelIndices( uv, texture, target ) {

	const { width, height } = texture.image;
	const px = Math.min( Math.floor( wrapTexCoord( uv.x, texture.wrapS ) * width ), width - 1 );
	const py = Math.min( Math.floor( wrapTexCoord( uv.y, texture.wrapT ) * height ), height - 1 );
	target.set( px, py );
	return target;

}
