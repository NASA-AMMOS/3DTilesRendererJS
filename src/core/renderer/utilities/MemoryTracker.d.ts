export class MemoryTracker {

	readonly total: number;
	get( key: any ): number;
	set( key: any, bytes: number ): void;
	delete( key: any ): void;

}
