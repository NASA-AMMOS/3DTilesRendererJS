import { readMagicBytes, arrayToString, getWorkingPath } from '../../src/core/renderer/utilities/LoaderUtils.js';

const encode = str => new TextEncoder().encode( str ).buffer;

describe( 'LoaderUtils', () => {

	describe( 'readMagicBytes', () => {

		it( 'should read the first four bytes of an ArrayBuffer.', () => {

			expect( readMagicBytes( encode( 'b3dmrest' ) ) ).toBe( 'b3dm' );
			expect( readMagicBytes( encode( 'pnts' ) ) ).toBe( 'pnts' );

		} );

		it( 'should read from a DataView, respecting its byte offset.', () => {

			const buffer = new TextEncoder().encode( 'xxcmpt....' ).buffer;
			expect( readMagicBytes( new DataView( buffer ) ) ).toBe( 'xxcm' );
			expect( readMagicBytes( new DataView( buffer, 2 ) ) ).toBe( 'cmpt' );

		} );

		it( 'should return null for JSON content.', () => {

			expect( readMagicBytes( encode( '{"asset":{}}' ) ) ).toBe( null );

		} );

		it( 'should return an empty string for null or too-short input.', () => {

			expect( readMagicBytes( null ) ).toBe( '' );
			expect( readMagicBytes( encode( 'b3d' ) ) ).toBe( '' );
			expect( readMagicBytes( new ArrayBuffer( 0 ) ) ).toBe( '' );

		} );

	} );

	describe( 'arrayToString', () => {

		it( 'should decode UTF-8 bytes.', () => {

			expect( arrayToString( new TextEncoder().encode( 'héllo wörld' ) ) ).toBe( 'héllo wörld' );

		} );

		it( 'should return an empty string for empty input.', () => {

			expect( arrayToString( new Uint8Array() ) ).toBe( '' );

		} );

	} );

	describe( 'getWorkingPath', () => {

		it( 'should return the directory of the url with a trailing slash.', () => {

			expect( getWorkingPath( 'https://example.com/tiles/tileset.json' ) ).toBe( 'https://example.com/tiles/' );
			expect( getWorkingPath( 'https://example.com/tileset.json' ) ).toBe( 'https://example.com/' );
			expect( getWorkingPath( 'tiles/sub/tileset.json' ) ).toBe( 'tiles/sub/' );

		} );

		it( 'should handle Windows-style separators.', () => {

			expect( getWorkingPath( 'C:\\tiles\\tileset.json' ) ).toBe( 'C:\\tiles/' );

		} );

		it( 'should append a trailing slash when the path has no separator.', () => {

			expect( getWorkingPath( 'tileset.json' ) ).toBe( 'tileset.json/' );

		} );

	} );

} );
