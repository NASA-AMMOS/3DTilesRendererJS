import { Group, Material } from 'three';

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
