export interface TrackedResourceOptions {

	label?: string | null;
	bytes?: number;
	dispose?: ( ( resource: any ) => void ) | null;

}

export class ResourceTracker {

	track( owner: any, resource: any, options?: TrackedResourceOptions ): void;
	release( owner: any, resource: any ): void;
	releaseAll( owner: any ): void;
	getBytes( owner: any, label?: string | null ): number;
	getTotalBytes(): number;
	getBytesByLabel( target?: Record<string, number> ): Record<string, number>;

}
