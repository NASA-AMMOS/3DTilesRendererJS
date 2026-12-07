import { Tile } from '3d-tiles-renderer/core';

export class TilesetMetadataPlugin {

	constructor();

	getTilesetMetadata( tile?: Tile | null, target?: Record<string, any> ): Record<string, any> | null;
	getTileMetadata( tile: Tile, target?: Record<string, any> ): Record<string, any> | null;
	getContentMetadata( tile: Tile, index?: number, target?: Record<string, any> ): Record<string, any> | null;
	getGroupMetadata( tile: Tile, index?: number, target?: Record<string, any> ): Record<string, any> | null;
	getSchema( tile?: Tile | null ): Record<string, any> | null;
	getStatistics( tile?: Tile | null ): Record<string, any> | null;

}
