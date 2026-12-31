import { OrthographicCamera, PerspectiveCamera } from 'three';
import { CameraTransitionManager } from '../../src/three/renderer/controls/CameraTransitionManager.js';

function createManager( near, far ) {

	const perspectiveCamera = new PerspectiveCamera( 60, 1, 1, 4000 );
	perspectiveCamera.position.set( 0, 0, 100 );
	perspectiveCamera.updateMatrixWorld();

	const orthographicCamera = new OrthographicCamera( - 1, 1, 1, - 1, near, far );
	const manager = new CameraTransitionManager( perspectiveCamera, orthographicCamera );
	manager.duration = 1000;
	return manager;

}

describe( 'CameraTransitionManager', () => {

	it.each( [[ 10, 1000 ], [ - 500, 1000 ]] )( 'should not change the orthographic camera planes when near is %i and far is %i.', ( near, far ) => {

		const manager = createManager( near, far );
		const { orthographicCamera } = manager;

		manager.toggle();
		manager.update( 0.5 );
		expect( manager.camera ).toBe( manager.transitionCamera );
		expect( orthographicCamera.near ).toBe( near );
		expect( orthographicCamera.far ).toBe( far );

		manager.update( 0.5 );
		expect( manager.camera ).toBe( orthographicCamera );
		expect( orthographicCamera.near ).toBe( near );
		expect( orthographicCamera.far ).toBe( far );

	} );

	it( 'should end the transition at the near and far planes of the orthographic camera.', () => {

		const manager = createManager( 10, 1000 );
		const { orthographicCamera, transitionCamera } = manager;

		// step more than once since the planes must stay the same on every update
		manager.toggle();
		manager.update( 0.5 );
		manager.update( 0.499999 );
		expect( manager.camera ).toBe( transitionCamera );

		// the cameras look down the z axis
		expect( transitionCamera.position.z - transitionCamera.near ).toBeCloseTo( orthographicCamera.position.z - 10, 1 );
		expect( transitionCamera.position.z - transitionCamera.far ).toBeCloseTo( orthographicCamera.position.z - 1000, 1 );

	} );

} );
