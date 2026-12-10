import { Tile } from '3d-tiles-renderer/core';

export class TilesetMetadataPlugin {

	constructor();

	getTilesetMetadata( tile?: Tile | null, target?: Record<string, any> ): Record<string, any> | null;
	getTileMetadata( tile: Tile, target?: Record<string, any> ): Record<string, any> | null;
	getContentMetadata( tile: Tile, target?: Record<string, any> ): Record<string, any> | null;
	getStatistics( tile?: Tile | null ): Record<string, any> | null;

}
