import {
	BufferGeometry,
	Color,
	FloatType,
	Group,
	Matrix4,
	Mesh,
	MeshBasicMaterial,
	NearestFilter,
	RedFormat,
	Vector2,
	WebGLRenderTarget,
} from 'three';
import { PointCloudMaterial } from './PointCloudMaterial.js';
import {
	ActiveNodesTexture,
	idFromOctantPath,
	octantPathFromImplicitTile,
} from './ActiveNodesTexture.js';

// TODO:
// - Run the edl depth pre-pass at a lower resolution. Three sizes points from the canvas, not the
// bound render target, so the sprites need scaling to match.
// - Render color and depth in one pass and composite with a full screen quad, the way potree does,
// to rasterize the points once instead of twice.
// - The "sphere" projection points can be clipped at the edges due to an incorrectly projected
// sprite scale that doesn't fully capture the sphere bounds.

const _vec2 = /* @__PURE__ */ new Vector2();
const _color = /* @__PURE__ */ new Color();
const _matrix = /* @__PURE__ */ new Matrix4();
const _sceneMatrix = /* @__PURE__ */ new Matrix4();

// Draws nothing. Its "onBeforeRender" is the only place the active renderer and camera are both
// known, and the render order runs it before the points.
class RenderHook extends Mesh {

	constructor( onBeforeRender ) {

		const geometry = new BufferGeometry();
		geometry.setDrawRange( 0, 0 );

		super( geometry, new MeshBasicMaterial( { colorWrite: false, depthWrite: false } ) );

		this.frustumCulled = false;
		this.renderOrder = - Infinity;
		this.onBeforeRender = onBeforeRender;

	}

	dispose() {

		this.geometry.dispose();
		this.material.dispose();

	}

}

/**
 * Plugin that applies display settings and eye dome lighting to loaded point content. Eye dome
 * lighting renders the points to a depth target first so each point can compare itself against
 * its neighbors as it rasterizes, shading silhouettes and creases.
 *
 * With `adaptivePointSize`, points of implicit ADD octree tilesets with a box root volume are
 * sized by the deepest active tile at their position, so a parent's points shrink once its
 * children load. The root's geometric error is used as the point spacing, halving per level.
 * Geometric error isn't a true point spacing, so adjust `pointScale` if gaps appear. Override
 * `getAdaptiveSizeRoot` and `getAdaptiveSizeOctant` to support other octrees.
 *
 * All the options below can be adjusted after construction.
 * @param {Object} [options]
 * @param {('square'|'round'|'sphere')} [options.pointShape='round'] Shape of the point sprites.
 * @param {number} [options.minPointSize=2] Smallest point size in pixels.
 * @param {number} [options.maxPointSize=50] Largest projected size in pixels of an attenuated point. Zero disables the cap.
 * @param {number} [options.edlStrength=0] Eye dome lighting falloff rate. Zero disables the effect and skips its depth pre-pass.
 * @param {number} [options.edlRadius=1.4] Radius of the eye dome lighting neighbor ring in css pixels, scaled by the renderer pixel ratio so the effect looks the same on every display.
 * @param {('none'|'node'|'depth'|'tile')} [options.debugColorMode='none'] Color points by the node they are sized by, that node's depth, or the tile they came from.
 * @param {boolean} [options.adaptivePointSize=false] Size the points of implicit ADD octree tilesets by the deepest active tile at their position.
 * @param {number} [options.pointScale=1] Multiplier on the point spacing used for adaptive point sizes.
 */
export class PointCloudEffectsPlugin {

	// Points are drawn larger than the point spacing to cover the gaps between them - potree uses
	// the same factor
	static SPACING_COVERAGE_FACTOR = 1.7;

	get adaptivePointSize() {

		return this._adaptivePointSize;

	}

	set adaptivePointSize( value ) {

		if ( value !== this._adaptivePointSize ) {

			this._adaptivePointSize = value;
			this._updateMaterials();

		}

	}

	get pointScale() {

		return this._pointScale;

	}

	set pointScale( value ) {

		if ( value !== this._pointScale ) {

			this._pointScale = value;
			this._updateMaterials();

		}

	}

	get pointShape() {

		return this._pointShape;

	}

	set pointShape( value ) {

		if ( value !== this._pointShape ) {

			this._pointShape = value;
			this._updateMaterials();

		}

	}

	get minPointSize() {

		return this._minPointSize;

	}

	set minPointSize( value ) {

		if ( value !== this._minPointSize ) {

			this._minPointSize = value;
			this._updateMaterials();

		}

	}

	get maxPointSize() {

		return this._maxPointSize;

	}

	set maxPointSize( value ) {

		if ( value !== this._maxPointSize ) {

			this._maxPointSize = value;
			this._updateMaterials();

		}

	}

	get edlStrength() {

		return this._edlStrength;

	}

	set edlStrength( value ) {

		if ( value !== this._edlStrength ) {

			this._edlStrength = value;
			this._updateMaterials();

		}

	}

	get edlRadius() {

		return this._edlRadius;

	}

	// scaled by the pixel ratio and pushed onto the materials by the depth pass
	set edlRadius( value ) {

		this._edlRadius = value;

	}

	get debugColorMode() {

		return this._debugColorMode;

	}

	set debugColorMode( value ) {

		if ( value !== this._debugColorMode ) {

			this._debugColorMode = value;
			this._updateMaterials();

		}

	}

	constructor( options = {} ) {

		const {
			pointShape = 'round',
			minPointSize = 2,
			maxPointSize = 50,
			edlStrength = 0,
			edlRadius = 1.4,
			debugColorMode = 'none',
			adaptivePointSize = false,
			pointScale = 1,
		} = options;

		this.name = 'POINT_CLOUD_EFFECTS_PLUGIN';
		this.tiles = null;

		this._pointShape = pointShape;
		this._minPointSize = minPointSize;
		this._maxPointSize = maxPointSize;
		this._debugColorMode = debugColorMode;
		this._edlStrength = edlStrength;
		this._edlRadius = edlRadius;
		this._adaptivePointSize = adaptivePointSize;
		this._pointScale = pointScale;

		// The active nodes texture of each octree and the loaded tiles using it, keyed by the octree
		// root. Rebuilt after any frame that changes the active tile set.
		this._activeNodesTextures = new Map();

		// The octree root, or null if the tile is not part of one, and the original size settings of
		// each points material
		this._materialInfo = new Map();
		this._activeSetDirty = false;
		this._onUpdateAfter = () => {

			if ( this._activeSetDirty ) {

				this._activeSetDirty = false;
				this._updateActiveNodes();

			}

		};

		// The target holds only a log depth, so a single channel is enough, and full float keeps
		// quantization from banding the shading.
		this._edlTarget = new WebGLRenderTarget( 1, 1, {
			format: RedFormat,
			type: FloatType,
			minFilter: NearestFilter,
			magFilter: NearestFilter,
		} );
		this._edlGroup = new Group();
		this._edlGroup.matrixWorldAutoUpdate = false;
		this._edlHook = new RenderHook( ( renderer, scene, camera ) => this._renderDepthPass( renderer, camera ) );

	}

	init( tiles ) {

		this.tiles = tiles;
		tiles.group.add( this._edlHook );
		tiles.addEventListener( 'update-after', this._onUpdateAfter );

		tiles.forEachLoadedModel( ( scene, tile ) => {

			this.processTileModel( scene, tile );

		} );
		this._activeSetDirty = true;

	}

	dispose() {

		this.tiles.removeEventListener( 'update-after', this._onUpdateAfter );

		// restore the saved size settings and remove the plugin's textures from the loaded materials
		this._materialInfo.forEach( ( info, material ) => {

			material.activeNodes = null;
			material.edlStrength = 0;
			material.edlTexture = null;
			material.size = info.originalSize;
			if ( material.sizeAttenuation !== info.originalSizeAttenuation ) {

				material.sizeAttenuation = info.originalSizeAttenuation;
				material.needsUpdate = true;

			}

		} );
		this._materialInfo.clear();

		this._activeNodesTextures.forEach( ( { texture } ) => texture.dispose() );
		this._activeNodesTextures.clear();

		this._edlHook.removeFromParent();
		this._edlHook.dispose();
		this._edlTarget.dispose();

		this.tiles = null;

	}

	setTileActive() {

		this._activeSetDirty = true;

	}

	disposeTile( tile ) {

		this._activeSetDirty = true;

		const { scene } = tile.engineData;
		if ( scene ) {

			scene.traverse( child => {

				this._materialInfo.delete( child.material );

			} );

		}

		// release the octree's texture with its last loaded tile
		const root = this.getAdaptiveSizeRoot( tile );
		const info = this._activeNodesTextures.get( root );
		if ( info && info.tiles.delete( tile ) && info.tiles.size === 0 ) {

			info.texture.dispose();
			this._activeNodesTextures.delete( root );

		}

	}

	/**
	 * Returns the root of the octree a tile is sized against when `adaptivePointSize` is enabled,
	 * or null if the tile is not part of one. By default the root of an implicit ADD octree with a
	 * box bounding volume. The root's bounding box is the octree's extent and its geometric error
	 * the point spacing at the top level.
	 * @param {Object} tile
	 * @returns {Object|null}
	 */
	getAdaptiveSizeRoot( tile ) {

		const data = tile.implicitTilingData;
		if ( ! data ) {

			return null;

		}

		const { root } = data;
		if ( root.refine !== 'ADD' || root.implicitTiling.subdivisionScheme !== 'OCTREE' || ! root.boundingVolume.box ) {

			return null;

		}

		return root;

	}

	/**
	 * Returns the octant path of a tile in its octree, one digit per level from the top with the
	 * octant as `4·x + 2·y + z`, or null if the tile is not a node of it.
	 * @param {Object} tile
	 * @returns {string|null}
	 */
	getAdaptiveSizeOctant( tile ) {

		const data = tile.implicitTilingData;
		return data ? octantPathFromImplicitTile( data.level, data.x, data.y, data.z ) : null;

	}

	processTileModel( scene, tile ) {

		const root = this.getAdaptiveSizeRoot( tile );
		scene.traverse( child => {

			if ( ! child.isPoints ) {

				return;

			}

			// content that does not bring its own point cloud material is converted so the
			// display settings and eye dome lighting apply to it
			if ( ! child.material.isPointCloudMaterial ) {

				const previousMaterial = child.material;
				child.material = new PointCloudMaterial( {
					color: previousMaterial.color,
					vertexColors: previousMaterial.vertexColors,
					size: previousMaterial.size,
					sizeAttenuation: previousMaterial.sizeAttenuation,
					map: previousMaterial.map,
					transparent: previousMaterial.transparent,
					opacity: previousMaterial.opacity,
				} );

				previousMaterial.dispose();

			}

			const { material } = child;
			this._materialInfo.set( material, {
				adaptiveRoot: root,
				originalSize: material.size,
				originalSizeAttenuation: material.sizeAttenuation,
			} );

			this._applyToMaterial( child.material );

		} );

		if ( root !== null ) {

			this._getActiveNodesTextureInfo( root ).tiles.add( tile );
			this._initAdaptiveMaterials( scene, root, this.getAdaptiveSizeOctant( tile ) );

		}

	}

	// Renders the visible points into the depth target so the main pass can read each point's
	// neighborhood.
	_renderDepthPass( renderer, camera ) {

		if ( this.edlStrength <= 0 ) {

			return;

		}

		const target = this._edlTarget;
		renderer.getDrawingBufferSize( _vec2 );
		if ( target.width !== _vec2.x || target.height !== _vec2.y ) {

			target.setSize( _vec2.x, _vec2.y );

		}

		// the world matrices are already up to date from the render in progress, so the group must
		// not recompute them
		const children = this._edlGroup.children;
		children.length = 0;
		this.tiles.group.traverseVisible( child => {

			if ( ! child.isPoints || ! child.material.isPointCloudMaterial ) {

				return;

			}

			children.push( child );

			// the target cannot stay bound as a texture while it is drawn into or the draw is
			// dropped as a feedback loop
			const { material } = child;
			material.edlTexture = null;
			material.edlDepthPass = true;

		} );

		const previousTarget = renderer.getRenderTarget();
		const previousAlpha = renderer.getClearAlpha();
		renderer.getClearColor( _color );

		renderer.setRenderTarget( target );
		renderer.setClearColor( 0x000000, 0 );
		renderer.clear();
		renderer.render( this._edlGroup, camera );

		renderer.setRenderTarget( previousTarget );
		renderer.setClearColor( _color, previousAlpha );

		children.forEach( scene => {

			const { material } = scene;
			material.edlTexture = target.texture;
			material.edlResolution.set( target.width, target.height );
			material.edlRadius = this.edlRadius * renderer.getPixelRatio();
			material.edlDepthPass = false;

		} );

		children.length = 0;

	}

	_getActiveNodesTextureInfo( root ) {

		if ( ! this._activeNodesTextures.has( root ) ) {

			this._activeNodesTextures.set( root, {
				texture: new ActiveNodesTexture(),
				tiles: new Set(),
			} );

		}

		return this._activeNodesTextures.get( root );

	}

	// Point the lod walk at the root box of the tile's octree. The box is mapped to a unit cube so
	// the walk halves every axis per level whatever the box proportions.
	_initAdaptiveMaterials( scene, root, octant ) {

		const [ cx, cy, cz, xx, xy, xz, yx, yy, yz, zx, zy, zz ] = root.boundingVolume.box;
		_matrix
			.set(
				2 * xx, 2 * yx, 2 * zx, cx - xx - yx - zx,
				2 * xy, 2 * yy, 2 * zy, cy - xy - yy - zy,
				2 * xz, 2 * yz, 2 * zz, cz - xz - yz - zz,
				0, 0, 0, 1,
			)
			.premultiply( root.engineData.transform )
			.invert();

		// measure the points relative to the tile scene and place them with its transform in the tiles
		// group, so it does not matter whether the scene has been added to the group yet
		scene.updateMatrixWorld( true );
		_sceneMatrix
			.copy( scene.matrixWorld )
			.invert()
			.premultiply( scene.matrix );
		_matrix.multiply( _sceneMatrix );

		const tileId = idFromOctantPath( octant );
		scene.traverse( child => {

			if ( child.isPoints ) {

				const { material } = child;
				material.nodeTransform.multiplyMatrices( _matrix, child.matrixWorld );
				material.tileId = tileId;

			}

		} );

	}

	// Encode the active tiles of every octree into its texture. With additive refinement every tile
	// above an active one is active, so each walk stops at the first inactive tile.
	_updateActiveNodes() {

		const { activeTiles } = this.tiles;
		const paths = [];
		const collect = tile => {

			if ( ! tile.traversal.active ) {

				return;

			}

			if ( activeTiles.has( tile ) ) {

				const octant = this.getAdaptiveSizeOctant( tile );
				if ( octant !== null ) {

					paths.push( octant );

				}

			}

			const { children } = tile;
			for ( let i = 0, l = children.length; i < l; i ++ ) {

				collect( children[ i ] );

			}

		};

		this._activeNodesTextures.forEach( ( { texture }, root ) => {

			paths.length = 0;
			collect( root );
			texture.update( paths );

		} );

	}

	_applyToMaterial( material ) {

		const { adaptiveRoot, originalSize, originalSizeAttenuation } = this._materialInfo.get( material );
		if ( adaptiveRoot !== null ) {

			const { sizeAttenuation } = material;
			if ( this.adaptivePointSize ) {

				material.activeNodes = this._getActiveNodesTextureInfo( adaptiveRoot ).texture;
				material.size = adaptiveRoot.geometricError * PointCloudEffectsPlugin.SPACING_COVERAGE_FACTOR * this.pointScale;
				material.sizeAttenuation = true;

			} else {

				material.activeNodes = null;
				material.size = originalSize;
				material.sizeAttenuation = originalSizeAttenuation;

			}

			// size attenuation is a shader define, so changing it needs a recompile
			if ( material.sizeAttenuation !== sizeAttenuation ) {

				material.needsUpdate = true;

			}

		}

		material.pointShape = this.pointShape;
		material.minPointSize = this.minPointSize;
		material.maxPointSize = this.maxPointSize;
		material.debugColorMode = this.debugColorMode;
		material.edlStrength = this.edlStrength;

	}

	_updateMaterials() {

		if ( ! this.tiles ) {

			return;

		}

		this.tiles.forEachLoadedModel( scene => {

			scene.traverse( child => {

				if ( child.material && child.material.isPointCloudMaterial ) {

					this._applyToMaterial( child.material );

				}

			} );

		} );

	}

}
