import { throttle } from '../../src/core/renderer/utilities/throttle.js';

const nextFrame = async () => new Promise( resolve => requestAnimationFrame( () => setTimeout( resolve, 0 ) ) );

describe( 'throttle', () => {

	it( 'should defer the callback to the next frame.', async () => {

		let calls = 0;
		const throttled = throttle( () => calls ++ );

		throttled();
		expect( calls ).toBe( 0 );

		await nextFrame();
		expect( calls ).toBe( 1 );

	} );

	it( 'should collapse multiple calls within the same frame into one.', async () => {

		let calls = 0;
		const throttled = throttle( () => calls ++ );

		throttled();
		throttled();
		throttled();

		await nextFrame();
		expect( calls ).toBe( 1 );

	} );

	it( 'should allow the callback to run again on a later frame.', async () => {

		let calls = 0;
		const throttled = throttle( () => calls ++ );

		throttled();
		await nextFrame();
		throttled();
		await nextFrame();

		expect( calls ).toBe( 2 );

	} );

	it( 'should keep separate throttled functions independent.', async () => {

		let a = 0;
		let b = 0;
		const throttledA = throttle( () => a ++ );
		const throttledB = throttle( () => b ++ );

		throttledA();
		throttledA();
		throttledB();

		await nextFrame();
		expect( a ).toBe( 1 );
		expect( b ).toBe( 1 );

	} );

} );
