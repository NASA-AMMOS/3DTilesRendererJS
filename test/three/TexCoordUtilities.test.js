import { ClampToEdgeWrapping, MirroredRepeatWrapping, RepeatWrapping, Vector2 } from 'three';
import { getTexelIndices } from '../../src/three/plugins/gltf/metadata/utilities/TexCoordUtilities.js';

describe( 'getTexelIndices', () => {

	it( 'should pick texels based on the texture wrap mode.', () => {

		const image = { width: 4, height: 4 };
		const target = new Vector2();
		getTexelIndices( new Vector2( 1.25, - 0.25 ), { image, wrapS: RepeatWrapping, wrapT: RepeatWrapping }, target );
		expect( target ).toEqual( new Vector2( 1, 3 ) );

		getTexelIndices( new Vector2( 1, 1.25 ), { image, wrapS: ClampToEdgeWrapping, wrapT: MirroredRepeatWrapping }, target );
		expect( target ).toEqual( new Vector2( 3, 3 ) );

	} );

} );
