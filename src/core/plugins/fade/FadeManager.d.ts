export class FadeManager {

	duration: number;
	fadeCount: number;
	onFadeComplete: ( ( object: any, visible: boolean ) => void ) | null;
	onFadeStart: ( ( object: any ) => void ) | null;
	onFadeSetComplete: ( () => void ) | null;
	onFadeSetStart: ( () => void ) | null;

	deleteObject( object: any ): void;
	completeFade( object: any ): void;
	completeAllFades(): void;
	forEachObject( callback: ( object: any, state: { fadeIn: number, fadeOut: number, fadeInTarget: number, fadeOutTarget: number } ) => void ): void;
	fadeIn( object: any ): void;
	fadeOut( object: any ): void;
	isFading( object: any ): boolean;
	isFadingOut( object: any ): boolean;
	update(): void;

}
