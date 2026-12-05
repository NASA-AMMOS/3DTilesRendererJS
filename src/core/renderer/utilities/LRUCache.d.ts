import { MemoryTracker } from './MemoryTracker.js';

export class LRUCache {

	minSize: number;
	maxSize: number;
	minBytesSize: number;
	maxBytesSize: number;
	unloadPercent: number;
	autoMarkUnused: boolean;
	memoryTracker: MemoryTracker;
	readonly cachedBytes: number;

	unloadPriorityCallback: ( item: any ) => number;

	isFull(): boolean;
	has( item: any ): boolean;
	isUsed( item: any ): boolean;

	add( item: any, removeCb: ( item: any ) => void ): boolean;
	remove( item: any ): boolean;

	/** @deprecated Use `memoryTracker` instead. */
	getMemoryUsage( item: any ): number;
	/** @deprecated Add the item's resources to `memoryTracker` instead. */
	setMemoryUsage( item: any, bytes: number ): void;

	setLoaded( item: any, value: boolean ): void;
	markUsed( item: any ): void;
	markUnused( item: any ): void;
	markAllUnused(): void;

	unloadUnusedContent(): void;
	scheduleUnload(): void;

}
