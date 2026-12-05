export class MemoryTracker {

	readonly total: number;
	readonly labels: { [ label: string ]: number };
	add( owner: any, key: any, bytes: number, label?: string ): void;
	remove( owner: any, key?: any ): void;
	getRemovedBytes( owner: any ): number;
	forEachResource( owner: any, callback: ( key: any, bytes: number, count: number, label: string ) => void ): void;

}
