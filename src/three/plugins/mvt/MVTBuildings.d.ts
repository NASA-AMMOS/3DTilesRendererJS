import { Group, Material } from 'three';

export interface MVTBuildingStyle {

	height?: number;
	minHeight?: number;
	fill?: string;
	baseFill?: string;
	visible?: boolean;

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

	dispose(): void;

}
