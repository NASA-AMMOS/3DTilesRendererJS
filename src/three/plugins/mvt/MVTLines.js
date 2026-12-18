import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, ShaderMaterial, Vector2, Vector3 } from 'three';

// width of the dark outline on each side of a line, in CSS pixels
const CASING_PIXELS = 1.5;

// narrowest fill in CSS pixels, so distant lines stay visible
const MIN_FILL_PIXELS = 1.5;

// longest corner offset as a multiple of the half width, so sharp turns don't spike
const MAX_MITER = 2;

// fraction of a line's draw distance at which it starts fading out
const FADE_START_RATIO = 0.8;

// The ribbons are pulled toward the camera by these ratios of their view distance so they draw
// over the surface they're draped on. Stretches hidden past the opaque ratio, behind terrain or
// buildings, are drawn faded up to the occluded ratio.
const OPAQUE_DEPTH_RATIO = 1.1;
const OCCLUDED_DEPTH_RATIO = 1.3;
const OCCLUDED_OPACITY = 0.3;

// casings draw before every fill so crossing lines don't outline each other, and both draw
// before the label glyphs
const CASING_RENDER_ORDER = 990;
const FILL_RENDER_ORDER = 992;

// ribbon vertices sit on both sides of each path sample
const ACROSS_DIRECTIONS = [ - 1, 1 ];
const VERTEX_ATTRIBUTES = [
	{ name: 'position', itemSize: 3 },
	{ name: 'side', itemSize: 3 },
	{ name: 'across', itemSize: 1 },
	{ name: 'halfWidth', itemSize: 1 },
	{ name: 'lineColor', itemSize: 3 },
	{ name: 'maxDistance', itemSize: 1 },
];

// each slot reserves this many indices per vertex, enough for two triangles per sample pair
const INDICES_PER_VERTEX = 3;
const INITIAL_VERTEX_CAPACITY = 1024;

// camera distance from the buffers' origin beyond which float32 offsets get coarse
const RECENTER_DISTANCE = 10000;

// Frames to check every undrawn line once. A vector tile can carry thousands of footpaths and
// driveways, too many to check each frame, while a line entering its draw distance fades in.
const SWEEP_FRAMES = 30;

// fewest undrawn lines checked per frame, so small sets are checked every frame
const MIN_SWEEP_BATCH = 256;

// Settling puts a sample on the bare surface, at height 0, when its ray misses the tiles. Samples
// this close to it count as missed.
const MISSED_SAMPLE_TOLERANCE = 0.01;

// Steepest climb, rise over ground distance, a line may make between samples. Settling lands on
// whatever its ray hits first ( a tree, a car, a coarse tile ), lifting a few samples into a steep
// blip, while paved roads rarely exceed 0.25.
const MAX_GRADE = 0.25;

// shader floats overflow past this, so unlimited draw distances are clamped to it
const MAX_DRAW_DISTANCE = 1e30;

const _inverseParentMatrix = /* @__PURE__ */ new Matrix4();
const _drawingBufferSize = /* @__PURE__ */ new Vector2();
const _cameraPosition = /* @__PURE__ */ new Vector3();
const _color = /* @__PURE__ */ new Color();
const _tangent = /* @__PURE__ */ new Vector3();
const _segment = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _side = /* @__PURE__ */ new Vector3();
const _surface = /* @__PURE__ */ new Vector3();
const _previousSurface = /* @__PURE__ */ new Vector3();
const _normal = /* @__PURE__ */ new Vector3();
const _offset = /* @__PURE__ */ new Vector3();
const _min = /* @__PURE__ */ new Vector3();
const _max = /* @__PURE__ */ new Vector3();
const _clip = [ 0, 1 ];

const vertexShader = /* glsl */`
	attribute vec3 side;
	attribute float across;
	attribute float halfWidth;
	attribute vec3 lineColor;
	attribute float maxDistance;

	uniform float casingPixels;
	uniform float depthRatio;
	uniform float pixelRatio;
	uniform vec2 resolution;

	varying float vAcross;
	varying float vFillHalf;
	varying float vTotalHalf;
	varying vec3 vColor;
	varying float vFade;

	void main() {

		vec4 center = modelViewMatrix * vec4( position, 1.0 );
		vFade = 1.0 - smoothstep( ${ FADE_START_RATIO.toFixed( 2 ) } * maxDistance, maxDistance, length( center.xyz ) );

		// world units covered by one drawing buffer pixel at the vertex depth
		float unitsPerPixel = 2.0 * max( - center.z, 0.001 ) / ( projectionMatrix[ 1 ][ 1 ] * resolution.y );
		float fillHalf = max( halfWidth, 0.5 * ${ MIN_FILL_PIXELS.toFixed( 2 ) } * pixelRatio * unitsPerPixel );
		float totalHalf = fillHalf + casingPixels * pixelRatio * unitsPerPixel;

		vec4 viewPosition = center + modelViewMatrix * vec4( side * ( across * totalHalf ), 0.0 );
		viewPosition.xyz /= depthRatio;
		gl_Position = projectionMatrix * viewPosition;

		vAcross = across * totalHalf;
		vFillHalf = fillHalf;
		vTotalHalf = totalHalf;
		vColor = lineColor;

	}
`;

const fragmentShader = /* glsl */`
	uniform vec3 casingColor;
	uniform float fillOpacity;
	uniform float opacity;

	varying float vAcross;
	varying float vFillHalf;
	varying float vTotalHalf;
	varying vec3 vColor;
	varying float vFade;

	void main() {

		float distance = abs( vAcross );
		float edge = max( fwidth( vAcross ), 1e-6 );
		float fill = 1.0 - smoothstep( vFillHalf - edge, vFillHalf, distance );

		#ifdef CASING

			float alpha = ( 1.0 - fill ) * ( 1.0 - smoothstep( vTotalHalf - edge, vTotalHalf, distance ) );
			vec3 color = casingColor;

		#else

			float alpha = fill * fillOpacity;
			vec3 color = vColor;

		#endif

		alpha *= opacity * vFade;
		if ( alpha < 0.004 ) discard;

		gl_FragColor = vec4( color, alpha );
		#include <tonemapping_fragment>
		#include <colorspace_fragment>

	}
`;

// Liang-Barsky step against one boundary, narrowing "_clip"; false when the segment misses
function clipBoundary( direction, distance ) {

	if ( direction === 0 ) {

		return distance >= 0;

	}

	const t = distance / direction;
	if ( direction < 0 ) {

		if ( t > _clip[ 1 ] ) {

			return false;

		}

		_clip[ 0 ] = Math.max( _clip[ 0 ], t );

	} else {

		if ( t < _clip[ 0 ] ) {

			return false;

		}

		_clip[ 1 ] = Math.min( _clip[ 1 ], t );

	}

	return true;

}

// Splits a path into the runs that lie inside "range", each a list of fractional sample indices
// ( 2.5 is halfway between samples 2 and 3 ). A feature overlaps the tiles next to its own, so
// without clipping neighboring tiles would draw the same stretch twice.
export function clipPathToRange( lat, lon, range ) {

	const [ minLon, minLat, maxLon, maxLat ] = range;
	const runs = [];
	let run = null;

	for ( let i = 0; i < lat.length - 1; i ++ ) {

		const dLon = lon[ i + 1 ] - lon[ i ];
		const dLat = lat[ i + 1 ] - lat[ i ];
		_clip[ 0 ] = 0;
		_clip[ 1 ] = 1;

		const inside =
			clipBoundary( - dLon, lon[ i ] - minLon ) &&
			clipBoundary( dLon, maxLon - lon[ i ] ) &&
			clipBoundary( - dLat, lat[ i ] - minLat ) &&
			clipBoundary( dLat, maxLat - lat[ i ] );

		if ( ! inside || _clip[ 0 ] >= _clip[ 1 ] ) {

			run = null;
			continue;

		}

		const start = i + _clip[ 0 ];
		const end = i + _clip[ 1 ];
		if ( run !== null && run[ run.length - 1 ] === start ) {

			run.push( end );

		} else {

			run = [ start, end ];
			runs.push( run );

		}

		if ( _clip[ 1 ] < 1 ) {

			run = null;

		}

	}

	return runs;

}

// Resolves a driver style to the fields a line is drawn with, or null when the line isn't drawn
function resolveStyle( style ) {

	if ( ! style || style.visible === false || ! ( style.lineWidth > 0 ) ) {

		return null;

	}

	return {
		color: style.stroke ?? '#ffffff',
		width: style.lineWidth,
		maxDistance: Math.min( style.maxDistance ?? Infinity, MAX_DRAW_DISTANCE ),
	};

}

// fits the entry's cull sphere around the line's samples, centered on their bounding box
function updateBounds( entry ) {

	const { line } = entry;
	_min.set( Infinity, Infinity, Infinity );
	_max.set( - Infinity, - Infinity, - Infinity );
	for ( const position of line.positions ) {

		_min.min( position );
		_max.max( position );

	}

	entry.center.addVectors( _min, _max ).multiplyScalar( 0.5 );
	entry.radius = _min.distanceTo( _max ) / 2;
	entry.boundsVersion = line.positionsVersion;

}

// whether the line is displayed, settled, enabled, and within its draw distance of "_cameraPosition"
function shouldDraw( entry ) {

	const { line, style } = entry;
	if ( style === null || ! entry.displayed || ! line.ready || ! line.enabled || line.positions.length < 2 ) {

		return false;

	}

	if ( entry.boundsVersion !== line.positionsVersion ) {

		updateBounds( entry );

	}

	return _cameraPosition.distanceTo( entry.center ) - entry.radius <= style.maxDistance;

}

function samplePath( positions, parameter, target ) {

	const index = Math.min( Math.floor( parameter ), positions.length - 2 );
	return target.lerpVectors( positions[ index ], positions[ index + 1 ], parameter - index );

}

function createMaterial( casing, depthRatio, opacity, uniforms ) {

	return new ShaderMaterial( {
		defines: casing ? { CASING: '' } : {},
		depthTest: true,
		depthWrite: false,
		transparent: true,
		toneMapped: false,
		vertexShader,
		fragmentShader,
		uniforms: {
			...uniforms,
			depthRatio: { value: depthRatio },
			opacity: { value: opacity },
		},
	} );

}

/**
 * Draws line annotations as ribbons draped on the tiles, at the ground width their style gives,
 * with a dark casing. Lines are drawn from the positions settled for label placement, and only
 * while their vector tile is exclusive so the levels of detail never overlap.
 *
 * Settling refines paths a few at a time while tiles stream in, so each drawn line owns a fixed
 * slot of the shared buffers and only re-settled slots are rewritten and uploaded. A line wholly
 * past its style's draw distance gives up its slot, and the rest fade out as they near it. Drawn
 * lines are checked every frame and the others a slice per frame.
 * @private
 */
export class MVTLines {

	/**
	 * Opacity of the line fills.
	 * @type {number}
	 */
	get fillOpacity() {

		return this._uniforms.fillOpacity.value;

	}

	set fillOpacity( value ) {

		this._uniforms.fillOpacity.value = value;

	}

	/**
	 * Color of the line casings.
	 * @type {Color}
	 */
	get casingColor() {

		return this._uniforms.casingColor.value;

	}

	// Whether lines may still come into view without the camera moving, because lines were added,
	// displayed, or restyled since the last full sweep.
	get hasPendingWork() {

		return this._pendingSweepFrames > 0;

	}

	/**
	 * @param {Object} options
	 * @param {function(Object): (Object|null)} options.getStyle - Returns the driver style of a line annotation.
	 */
	constructor( options ) {

		const { getStyle } = options;

		this.group = new Group();
		this.group.name = 'MVTLines';
		this.getStyle = getStyle;
		this.surface = null;

		// Whether any slot was written or released. Cleared by the caller once it has scheduled a
		// render.
		this.changed = false;

		this._entries = new Map();
		this._drawn = new Set();
		this._sweep = [];
		this._sweepCursor = 0;
		this._pendingSweepFrames = 0;
		this._geometry = new BufferGeometry();
		this._vertexCapacity = 0;
		this._hasOrigin = false;

		// free stretches of the vertex buffers, sorted by start with no two adjacent
		this._freeSlots = [];

		// scratch buffers, grown to the longest line
		this._points = [];
		this._drapedPositions = [];
		this._drapedHeights = [];
		this._sampleHeights = [];
		this._segmentLengths = [];
		this._previousHits = [];

		this._uniforms = {
			casingColor: { value: new Color( 0x000000 ) },
			casingPixels: { value: CASING_PIXELS },
			fillOpacity: { value: 0.6 },
			pixelRatio: { value: 1 },
			resolution: { value: new Vector2( 1, 1 ) },
		};

		const passes = [
			{ casing: true, depthRatio: OCCLUDED_DEPTH_RATIO, opacity: OCCLUDED_OPACITY, order: CASING_RENDER_ORDER },
			{ casing: true, depthRatio: OPAQUE_DEPTH_RATIO, opacity: 1, order: CASING_RENDER_ORDER + 1 },
			{ casing: false, depthRatio: OCCLUDED_DEPTH_RATIO, opacity: OCCLUDED_OPACITY, order: FILL_RENDER_ORDER },
			{ casing: false, depthRatio: OPAQUE_DEPTH_RATIO, opacity: 1, order: FILL_RENDER_ORDER + 1 },
		];

		this._materials = passes.map( ( { casing, depthRatio, opacity } ) => {

			return createMaterial( casing, depthRatio, opacity, this._uniforms );

		} );

		passes.forEach( ( { order }, i ) => {

			const mesh = new Mesh( this._geometry, this._materials[ i ] );
			mesh.frustumCulled = false;
			mesh.renderOrder = order;
			this.group.add( mesh );

		} );

		this.group.children[ 0 ].onBeforeRender = renderer => {

			renderer.getDrawingBufferSize( _drawingBufferSize );
			this._uniforms.pixelRatio.value = renderer.getPixelRatio();
			this._uniforms.resolution.value.copy( _drawingBufferSize );

		};

		this._growCapacity( INITIAL_VERTEX_CAPACITY );
		this._geometry.setDrawRange( 0, 0 );

	}

	// Tracks the lines of a newly displayed vector tile. They're drawn once "setDisplayed" marks
	// them displayed.
	add( lines ) {

		for ( const line of lines ) {

			const entry = {
				line,
				displayed: false,
				style: null,
				runs: [],
				vertexCount: 0,
				slot: - 1,
				version: - 1,
				center: new Vector3(),
				radius: 0,
				boundsVersion: - 1,
				sweepIndex: - 1,
			};

			this._entries.set( line, entry );
			this._applyStyle( entry );

		}

		this._pendingSweepFrames = SWEEP_FRAMES;

	}

	// drops the lines of a hidden vector tile
	delete( lines ) {

		for ( const line of lines ) {

			const entry = this._entries.get( line );
			if ( entry === undefined ) {

				continue;

			}

			this._release( entry );
			this._removeFromSweep( entry );
			this._entries.delete( line );

		}

		this._updateDrawRange();

	}

	setDisplayed( line, displayed ) {

		const entry = this._entries.get( line );
		if ( entry !== undefined ) {

			entry.displayed = displayed;
			this._pendingSweepFrames = SWEEP_FRAMES;

		}

	}

	// re-reads every line's style, after the driver changed
	updateStyles() {

		this._entries.forEach( entry => {

			this._release( entry );
			this._removeFromSweep( entry );
			this._applyStyle( entry );

		} );

		this._pendingSweepFrames = SWEEP_FRAMES;
		this._updateDrawRange();

	}

	// Rewrites drawn lines that were re-settled, releases those hidden or out of range, and draws
	// the next slice of the others that came into range. Called once per frame.
	update( camera, surface ) {

		this.surface = surface;
		const recentered = this._recenterIfFar( camera );
		for ( const entry of this._drawn ) {

			if ( ! shouldDraw( entry ) ) {

				this._release( entry );

			} else if ( recentered || entry.version !== entry.line.positionsVersion ) {

				this._writeLine( entry );

			}

		}

		const { _sweep } = this;
		const batch = Math.min( _sweep.length, Math.max( MIN_SWEEP_BATCH, Math.ceil( _sweep.length / SWEEP_FRAMES ) ) );
		for ( let step = 0; step < batch; step ++ ) {

			if ( this._sweepCursor >= _sweep.length ) {

				this._sweepCursor = 0;

			}

			const entry = _sweep[ this._sweepCursor ];
			this._sweepCursor ++;
			if ( entry.slot !== - 1 || ! shouldDraw( entry ) ) {

				continue;

			}

			entry.slot = this._allocate( entry.vertexCount );
			this._drawn.add( entry );
			this._writeLine( entry );

		}

		this._pendingSweepFrames = Math.max( this._pendingSweepFrames - 1, 0 );
		this._updateDrawRange();

	}

	dispose() {

		this._geometry.dispose();
		this._materials.forEach( material => material.dispose() );

	}

	_applyStyle( entry ) {

		const { line } = entry;
		const style = resolveStyle( this.getStyle( line ) );
		const runs = style === null ? [] : clipPathToRange( line.lat, line.lon, line.range );

		entry.style = style;
		entry.runs = runs;
		entry.vertexCount = runs.reduce( ( count, run ) => count + run.length * 2, 0 );
		if ( style !== null && entry.vertexCount > 0 ) {

			entry.sweepIndex = this._sweep.length;
			this._sweep.push( entry );

		}

	}

	_writeLine( entry ) {

		const { line, runs, slot, style, vertexCount } = entry;
		const geometry = this._geometry;
		const position = geometry.getAttribute( 'position' );
		const side = geometry.getAttribute( 'side' );
		const across = geometry.getAttribute( 'across' );
		const halfWidth = geometry.getAttribute( 'halfWidth' );
		const lineColor = geometry.getAttribute( 'lineColor' );
		const maxDistance = geometry.getAttribute( 'maxDistance' );
		const index = geometry.getIndex();
		const origin = this.group.position;

		entry.version = line.positionsVersion;
		const positions = this._drapePositions( line );
		if ( positions === null ) {

			index.array.fill( 0, slot * INDICES_PER_VERTEX, ( slot + vertexCount ) * INDICES_PER_VERTEX );
			this._markSlotUpdated( slot, vertexCount, false );
			return;

		}

		_color.set( style.color );
		let vertex = slot;
		let indexOffset = slot * INDICES_PER_VERTEX;
		for ( const run of runs ) {

			const points = this._samplePoints( positions, run );
			for ( let i = 0; i < run.length; i ++ ) {

				const point = points[ i ];
				const previous = points[ Math.max( i - 1, 0 ) ];
				const next = points[ Math.min( i + 1, run.length - 1 ) ];

				_tangent.subVectors( next, previous ).normalize();
				this.surface.getPositionToNormal( point, _up );
				_side.crossVectors( _tangent, _up ).normalize();
				if ( i > 0 && i < run.length - 1 ) {

					const cosine = _tangent.dot( _segment.subVectors( next, point ).normalize() );
					_side.multiplyScalar( 1 / Math.max( cosine, 1 / MAX_MITER ) );

				}

				for ( const direction of ACROSS_DIRECTIONS ) {

					position.setXYZ( vertex, point.x - origin.x, point.y - origin.y, point.z - origin.z );
					side.setXYZ( vertex, _side.x, _side.y, _side.z );
					across.setX( vertex, direction );
					halfWidth.setX( vertex, style.width / 2 );
					lineColor.setXYZ( vertex, _color.r, _color.g, _color.b );
					maxDistance.setX( vertex, style.maxDistance );
					vertex ++;

				}

				if ( i > 0 ) {

					const base = vertex - 4;
					index.setX( indexOffset, base );
					index.setX( indexOffset + 1, base + 1 );
					index.setX( indexOffset + 2, base + 2 );
					index.setX( indexOffset + 3, base + 1 );
					index.setX( indexOffset + 4, base + 3 );
					index.setX( indexOffset + 5, base + 2 );
					indexOffset += 6;

				}

			}

		}

		// collapse the slot's unused indices
		index.array.fill( slot, indexOffset, ( slot + vertexCount ) * INDICES_PER_VERTEX );
		this._markSlotUpdated( slot, vertexCount, true );

	}

	// collapses the line's triangles and returns its slot to the free list
	_release( entry ) {

		if ( entry.slot === - 1 ) {

			return;

		}

		const index = this._geometry.getIndex();
		const start = entry.slot * INDICES_PER_VERTEX;
		index.array.fill( 0, start, start + entry.vertexCount * INDICES_PER_VERTEX );
		this._markSlotUpdated( entry.slot, entry.vertexCount, false );
		this._free( entry.slot, entry.vertexCount );
		entry.slot = - 1;
		this._drawn.delete( entry );

	}

	// swaps the last sweep entry into the removed one's place
	_removeFromSweep( entry ) {

		const { _sweep } = this;
		if ( entry.sweepIndex === - 1 ) {

			return;

		}

		const last = _sweep.pop();
		if ( last !== entry ) {

			_sweep[ entry.sweepIndex ] = last;
			last.sweepIndex = entry.sweepIndex;

		}

		entry.sweepIndex = - 1;

	}

	_markSlotUpdated( slot, vertexCount, vertices ) {

		const geometry = this._geometry;
		this.changed = true;
		if ( vertices ) {

			for ( const { name } of VERTEX_ATTRIBUTES ) {

				const attribute = geometry.getAttribute( name );
				attribute.addUpdateRange( slot * attribute.itemSize, vertexCount * attribute.itemSize );
				attribute.needsUpdate = true;

			}

		}

		const index = geometry.getIndex();
		index.addUpdateRange( slot * INDICES_PER_VERTEX, vertexCount * INDICES_PER_VERTEX );
		index.needsUpdate = true;

	}

	// first fit, growing the buffers when no free slot is large enough
	_allocate( size ) {

		let slotIndex = this._findFreeSlot( size );
		if ( slotIndex === - 1 ) {

			this._growCapacity( Math.max( this._vertexCapacity * 2, this._vertexCapacity + size ) );
			slotIndex = this._findFreeSlot( size );

		}

		const slot = this._freeSlots[ slotIndex ];
		const { start } = slot;
		slot.start += size;
		slot.size -= size;
		if ( slot.size === 0 ) {

			this._freeSlots.splice( slotIndex, 1 );

		}

		return start;

	}

	_findFreeSlot( size ) {

		const { _freeSlots } = this;
		for ( let i = 0; i < _freeSlots.length; i ++ ) {

			if ( _freeSlots[ i ].size >= size ) {

				return i;

			}

		}

		return - 1;

	}

	_free( start, size ) {

		const { _freeSlots } = this;
		let i = 0;
		while ( i < _freeSlots.length && _freeSlots[ i ].start < start ) {

			i ++;

		}

		const previous = _freeSlots[ i - 1 ];
		const next = _freeSlots[ i ];
		const joinsPrevious = previous !== undefined && previous.start + previous.size === start;
		const joinsNext = next !== undefined && start + size === next.start;
		if ( joinsPrevious && joinsNext ) {

			previous.size += size + next.size;
			_freeSlots.splice( i, 1 );

		} else if ( joinsPrevious ) {

			previous.size += size;

		} else if ( joinsNext ) {

			next.start = start;
			next.size += size;

		} else {

			_freeSlots.splice( i, 0, { start, size } );

		}

	}

	// draws up to the end of the last occupied slot
	_updateDrawRange() {

		const { _freeSlots, _vertexCapacity } = this;
		const last = _freeSlots[ _freeSlots.length - 1 ];
		const end = last !== undefined && last.start + last.size === _vertexCapacity ? last.start : _vertexCapacity;
		this._geometry.setDrawRange( 0, end * INDICES_PER_VERTEX );

	}

	// The line's settled positions, with samples whose ray missed the tiles raised to a height
	// interpolated from the nearest settled samples on each side, so tile gaps don't pull the line
	// down to the bare surface. Heights are then capped so no stretch climbs steeper than
	// "MAX_GRADE", keeping the lower samples where settling produced a steep blip. Null when no
	// sample was settled.
	_drapePositions( line ) {

		const { lat, lon, positions } = line;
		const { surface, _drapedHeights, _drapedPositions, _previousHits, _sampleHeights, _segmentLengths } = this;
		const count = positions.length;
		let hitCount = 0;
		let lastHit = - 1;
		for ( let i = 0; i < count; i ++ ) {

			surface.getCartographicToPosition( lat[ i ], lon[ i ], 0, _surface );
			_segmentLengths[ i ] = i === 0 ? 0 : _surface.distanceTo( _previousSurface );
			_previousSurface.copy( _surface );

			if ( positions[ i ].distanceTo( _surface ) < MISSED_SAMPLE_TOLERANCE ) {

				_drapedHeights[ i ] = NaN;

			} else {

				surface.getCartographicToNormal( lat[ i ], lon[ i ], _normal );
				_drapedHeights[ i ] = _offset.subVectors( positions[ i ], _surface ).dot( _normal );
				lastHit = i;
				hitCount ++;

			}

			_sampleHeights[ i ] = _drapedHeights[ i ];
			_previousHits[ i ] = lastHit;

		}

		if ( hitCount === 0 ) {

			return null;

		}

		let nextHit = - 1;
		for ( let i = count - 1; i >= 0; i -- ) {

			if ( ! Number.isNaN( _drapedHeights[ i ] ) ) {

				nextHit = i;
				continue;

			}

			const previous = _previousHits[ i ];
			if ( previous === - 1 ) {

				_sampleHeights[ i ] = _drapedHeights[ nextHit ];

			} else if ( nextHit === - 1 ) {

				_sampleHeights[ i ] = _drapedHeights[ previous ];

			} else {

				const t = ( i - previous ) / ( nextHit - previous );
				_sampleHeights[ i ] = _drapedHeights[ previous ] + ( _drapedHeights[ nextHit ] - _drapedHeights[ previous ] ) * t;

			}

		}

		// Each sample is capped by its neighbor's capped height plus the allowed climb, once in each
		// direction, which caps it against every other sample of the line.
		let capped = false;
		for ( let i = 1; i < count; i ++ ) {

			const limit = _sampleHeights[ i - 1 ] + MAX_GRADE * _segmentLengths[ i ];
			if ( _sampleHeights[ i ] > limit ) {

				_sampleHeights[ i ] = limit;
				capped = true;

			}

		}

		for ( let i = count - 2; i >= 0; i -- ) {

			const limit = _sampleHeights[ i + 1 ] + MAX_GRADE * _segmentLengths[ i + 1 ];
			if ( _sampleHeights[ i ] > limit ) {

				_sampleHeights[ i ] = limit;
				capped = true;

			}

		}

		if ( ! capped && hitCount === count ) {

			return positions;

		}

		while ( _drapedPositions.length < count ) {

			_drapedPositions.push( new Vector3() );

		}

		for ( let i = 0; i < count; i ++ ) {

			const target = _drapedPositions[ i ];
			if ( _sampleHeights[ i ] === _drapedHeights[ i ] ) {

				target.copy( positions[ i ] );

			} else {

				surface.getCartographicToPosition( lat[ i ], lon[ i ], _sampleHeights[ i ], target );

			}

		}

		return _drapedPositions;

	}

	_samplePoints( positions, run ) {

		const { _points } = this;
		while ( _points.length < run.length ) {

			_points.push( new Vector3() );

		}

		for ( let i = 0; i < run.length; i ++ ) {

			samplePath( positions, run[ i ], _points[ i ] );

		}

		return _points;

	}

	// reallocates the buffers, keeping the written slots, and frees the added space
	_growCapacity( vertexCapacity ) {

		const geometry = this._geometry;
		const previousCapacity = this._vertexCapacity;
		const previousArrays = VERTEX_ATTRIBUTES.map( ( { name } ) => geometry.getAttribute( name )?.array );
		const previousIndex = geometry.getIndex()?.array;

		geometry.dispose();
		VERTEX_ATTRIBUTES.forEach( ( { name, itemSize }, i ) => {

			const array = new Float32Array( vertexCapacity * itemSize );
			if ( previousArrays[ i ] !== undefined ) {

				array.set( previousArrays[ i ] );

			}

			geometry.setAttribute( name, new BufferAttribute( array, itemSize ) );

		} );

		const index = new Uint32Array( vertexCapacity * INDICES_PER_VERTEX );
		if ( previousIndex !== undefined ) {

			index.set( previousIndex );

		}

		geometry.setIndex( new BufferAttribute( index, 1 ) );

		this._vertexCapacity = vertexCapacity;
		this._free( previousCapacity, vertexCapacity - previousCapacity );

	}

	// Moves the buffers' origin to the camera when it has moved far from it, so vertex offsets
	// stay small enough for float32. Every drawn slot must then be rewritten.
	_recenterIfFar( camera ) {

		const { group } = this;
		_cameraPosition.setFromMatrixPosition( camera.matrixWorld );
		if ( group.parent !== null ) {

			_inverseParentMatrix.copy( group.parent.matrixWorld ).invert();
			_cameraPosition.applyMatrix4( _inverseParentMatrix );

		}

		if ( this._hasOrigin && _cameraPosition.distanceTo( group.position ) < RECENTER_DISTANCE ) {

			return false;

		}

		this._hasOrigin = true;
		group.position.copy( _cameraPosition );
		group.updateMatrixWorld( true );
		return true;

	}

}
