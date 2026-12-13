import { Group, Material } from 'three';

export interface MVTBuildingStyle {

	height?: number;
	minHeight?: number;
	fill?: string;
	baseFill?: string;

}

export class MVTBuildings {

	readonly ColorMode: {
		NONE: number,
		ID: number,
		LEVEL: number,
		TILE: number,
	};

	colorMode: number;
	group: Group;
	material: Material;

	redraw(): void;
	dispose(): void;

}
