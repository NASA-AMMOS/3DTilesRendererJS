import { TerrainRGBMeshPlugin } from './TerrainRGBMeshPlugin.js';

/**
 * [TerrainRGBMeshPlugin](#terrainrgbmeshplugin) for the Terrarium encoding.
 * @extends TerrainRGBMeshPlugin
 */
export class TerrariumMeshPlugin extends TerrainRGBMeshPlugin {

	constructor( options = {} ) {

		super( options );

		this.name = 'TERRARIUM_MESH_PLUGIN';

	}

	decodeElevation( r, g, b ) {

		return ( r * 256 + g + b / 256 ) - 32768;

	}

}
