import { Vector3, Texture, Object3D } from 'three';
import { GLTFLoaderPlugin } from 'three/addons/loaders/GLTFLoader.js';

export class GLTFStructuralMetadataExtension implements GLTFLoaderPlugin {

	name: 'EXT_structural_metadata';

}

export class StructuralMetadata {

	constructor( definition: any, textures: Array<Texture | null>, buffers: Array<ArrayBuffer>, nodeMetadata?: any, object?: Object3D | null );

	textures: Array<Texture | null>;

	getPropertyTableData( tableIndex: number, id: number, target?: object | null ): any;
	getPropertyTableData( tableIndices: Array<number>, ids: Array<number>, target?: Array<any> | null ): Array<any>;
	getPropertyTableInfo( tableIndex: number ): { name: string, className: string };
	getPropertyTableInfo( tableIndices?: Array<number> | null ): Array<{ name: string, className: string }>;

	getPropertyTextureData( triangle: number, barycoord: Vector3, target?: Array<any> ): Array<any>;
	getPropertyTextureDataAsync( triangle: number, barycoord: Vector3, target?: Array<any> ): Promise<Array<any>>;
	getPropertyTextureInfo(): Array<{
		name: string,
		className: string,
		properties: {
			[key: string]: {
				index: number,
				texCoord: number,
				channels: Array<number>,
			}
		}
	}>;

	getPropertyAttributeData( attributeIndex: number, target?: Array<any> ): Array<any>;
	getPropertyAttributeInfo(): Array<{ name: string, className: string }>;

	dispose(): void;

}
