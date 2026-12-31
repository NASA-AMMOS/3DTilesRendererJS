import { LoaderBase } from '3d-tiles-renderer/core';
import { LoadingManager } from 'three';

interface WMTSBoundingBox {
	crs: string,
	lowerCorner: [ number, number ],
	upperCorner: [ number, number ],
	bounds: [ number, number, number, number ],
}

interface WMTSServiceIdentification {
	title: string;
	abstract: string;
	serviceType: string;
	serviceTypeVersion: string;
}

export interface WMTSTileMatrix {
	identifier: string,
	matrixWidth: number,
	matrixHeight: number,
	tileWidth?: number,
	tileHeight?: number,
	tileBounds: Array<number>,
}

export interface WMTSTileMatrixSet {
	title: string;
	identifier: string;
	abstract: string;
	supportedCRS: string;
	tileMatrices: Array<WMTSTileMatrix>;
}

export interface WMTSLayer {
	title: string;
	identifier: string;
	format: string;
	boundingBox: WMTSBoundingBox,
	dimensions: Array<{ identifier: string, values: Array<string>, current: boolean, defaultValue: string }>;
	styles: Array<{ identifier: string, title: string, isDefault: string }>,
	resourceUrls: Array<{ template: string, format: string, resourceType: string }>,
	tileMatrixSets: Array<WMTSTileMatrixSet>,
}

export interface WMTSCapabilitiesResult {
	serviceIdentification: WMTSServiceIdentification,
	tileMatrixSets: Array<WMTSTileMatrixSet>,
	layers: Array<WMTSLayer>,
}

export class WMTSCapabilitiesLoader<Result = WMTSCapabilitiesResult, ParseResult = Result>
	extends LoaderBase<Result, ParseResult> {

	constructor( manager?: LoadingManager );

}
