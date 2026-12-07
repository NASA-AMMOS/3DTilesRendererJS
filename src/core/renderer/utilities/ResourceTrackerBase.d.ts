export class ResourceTrackerBase {

	track( owner: any, resource: any ): void;
	release( owner: any, resource: any ): void;
	releaseAll( owner: any ): void;
	getBytes( owner: any ): number;

	getResourceBytes( resource: any ): number;
	disposeResource( resource: any ): void;

}
