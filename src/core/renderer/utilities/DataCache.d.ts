export class DataCache<T = any> {

	readonly count: number;
	readonly cachedBytes: number;
	readonly active: number;

	fetchItem( keys: Array<any>, signal: AbortSignal ): T | Promise<T>;
	disposeItem( item: T | null, keys: Array<any> ): void;
	getMemoryUsage( item: T ): number;

	setData( ...args: Array<any> ): T;
	lock( ...args: Array<any> ): T | Promise<T>;
	release( ...args: Array<any> ): void;
	get( ...args: Array<any> ): T | null;
	has( ...args: Array<any> ): boolean;
	forEachItem( callback: ( item: T, keys: Array<any> ) => void ): void;
	dispose(): void;

}
