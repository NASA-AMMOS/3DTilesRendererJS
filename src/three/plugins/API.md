<!-- This file is generated automatically. Do not edit it directly. -->
# 3d-tiles-renderer/three/plugins

## BaseRegion

Abstract base class for `LoadRegionPlugin` regions. Subclass and override
`intersectsTile` to define custom load regions.



### .constructor

```js
constructor(
	{
		// Geometric error target used when this region controls
		// refinement.
		errorTarget = 10: number,

		// When `true`, tiles outside this region are suppressed (mask
		// mode).
		mask = false: boolean,
	}
)
```

## OBBRegion

_extends [`BaseRegion`](#baseregion)_

An oriented bounding-box load region. Only tiles that intersect `obb` are loaded.



### .constructor

```js
constructor(
	{
		// The oriented bounding box; defaults to an empty OBB at the
		// origin.
		obb?: OBB,

		// Geometric error target for tiles inside the region.
		errorTarget = 10: number,

		// Mask mode — suppresses tiles outside this region.
		mask = false: boolean,
	}
)
```

## RayRegion

_extends [`BaseRegion`](#baseregion)_

A ray-based load region. Only tiles that intersect `ray` are loaded.



### .constructor

```js
constructor(
	{
		// The ray; defaults to a ray at the origin pointing in +Z.
		ray?: Ray,

		// Geometric error target for tiles inside the region.
		errorTarget = 10: number,

		// Mask mode — suppresses tiles outside this region.
		mask = false: boolean,
	}
)
```

## SphereRegion

_extends [`BaseRegion`](#baseregion)_

A spherical load region. Only tiles that intersect `sphere` are loaded.



### .constructor

```js
constructor(
	{
		// The sphere volume; defaults to an empty sphere at the
		// origin.
		sphere?: Sphere,

		// Geometric error target for tiles inside the region.
		errorTarget = 10: number,

		// Mask mode — suppresses tiles outside this region.
		mask = false: boolean,
	}
)
```

## BatchedTilesPlugin

Plugin that uses three.js `BatchedMesh` to limit the number of draw calls required and
improve performance. The `BatchedMesh` geometry and instance size are automatically resized
and optimized as new geometry is added and removed. Note that the `renderer` field is
required. Requires Three.js r170 or later.

> [!WARNING]
> All tile geometry rendered with `BatchedMesh` will use the same material and only a single
> material map is supported. Only tile geometry containing a single mesh is supported. Not
> compatible with plugins that modify mesh materials or rely on bespoke mesh data (e.g.
> `TilesFadePlugin`, `DebugTilesPlugin`, GLTF Metadata extensions).


### .constructor

```js
constructor(
	{
		// The renderer used to generate a `WebGLArrayRenderTarget`.
		renderer: WebGLRenderer,

		// Initial number of instances in the batched mesh.
		instanceCount = 500: number,

		// Minimum vertex space to reserve per tile geometry added.
		vertexCount = 1000: number,

		// Minimum index space to reserve per tile geometry added.
		indexCount = 1000: number,

		// Fraction by which to grow the mesh when capacity is
		// exceeded.
		expandPercent = 0.25: number,

		// Hard cap on instance count (clamped to GPU limits).
		maxInstanceCount = Infinity: number,

		// Free the original tile scene after batching. Set to `false`
		// when used with `UnloadTilesPlugin`.
		discardOriginalContent = true: boolean,

		// Override width/height for the texture array; defaults to the
		// first tile's texture size.
		textureSize = null: number | null,

		// Custom material for the batched mesh; defaults to the first
		// tile's material type.
		material = null: Material | null,
	}
)
```

## CesiumIonAuthPlugin

_extends [`CesiumIonAuthPlugin`](../../core/plugins/API.md#cesiumionauthplugin)_

Plugin for authenticating requests to Cesium Ion. Handles token refresh, asset
endpoint resolution, and attribution collection. Auto-registration of terrain and
imagery plugins via `assetTypeHandler` is deprecated — provide a custom handler
instead.



### .constructor

```js
constructor(
	{
		// Cesium Ion API token.
		apiToken?: string,

		// Cesium Ion asset ID, or `null` when using an explicit root
		// URL.
		assetId = null: string | null,

		// Automatically refresh the token on 4xx errors.
		autoRefreshToken = false: boolean,

		// Apply recommended renderer settings for Cesium Ion assets.
		useRecommendedSettings = true: boolean,

		// Callback `(type, tiles, asset)` invoked for non-3DTILES
		// asset types.
		assetTypeHandler?: function,
	}
)
```

## ImageOverlay

Base class for all image overlays. Provides the interface that `ImageOverlayPlugin` uses to
fetch, lock, and release overlay textures.



### .downloadQueue

```js
downloadQueue: DownloadPriorityQueue
```

Download queue managing the overlay's concurrent image downloads per server origin.



### .constructor

```js
constructor(
	{
		// Opacity of the overlay layer (0–1).
		opacity = 1: number,

		// Tint color multiplied with the overlay texture.
		color = 0xffffff: number | Color,

		// World-space transform defining the plane for planar
		// projection. If null, cartographic (lat/lon) projection is
		// used instead.
		frame = null: Matrix4,

		// Optional function `(url) => url` called before every fetch
		// to allow URL rewriting or token injection.
		preprocessURL = null: function,

		// If true, the overlay alpha channel masks the underlying tile
		// surface rather than blending on top of it.
		alphaMask = false: boolean,

		// If true, inverts the alpha channel before applying the mask
		// or blend.
		alphaInvert = false: boolean,
	}
)
```

## GeoJSONOverlay

_extends [`ImageOverlay`](#imageoverlay)_

Overlay that rasterizes a GeoJSON dataset onto 3D tile geometry. Features are drawn using the
Canvas 2D API at the tile's native resolution. Per-feature style overrides can be provided via
the `strokeStyle`, `fillStyle`, `strokeWidth`, and `pointRadius` properties on each GeoJSON
feature's `properties` object.



### .constructor

```js
constructor(
	{
		// GeoJSON FeatureCollection or Feature object to render. If
		// not provided, `url` must be set so the data can be fetched
		// on init.
		geojson = null: Object,

		// URL to a GeoJSON file to fetch on initialization (used when
		// `geojson` is not supplied directly).
		url = null: string,

		// Canvas resolution (pixels) used when compositing tiles.
		resolution = 256: number,

		// Per-feature style callback. When provided, overrides
		// `strokeStyle`, `fillStyle`, `strokeWidth`, and
		// `pointRadius`.
		getStyle?: (
			feature: Object,
			properties: Object
		) => VectorTileStyle | null,

		// Radius in pixels used to render Point features.
		pointRadius = 6: number,

		// Canvas stroke style for feature outlines.
		strokeStyle = 'white': string,

		// Stroke line width in pixels.
		strokeWidth = 2: number,

		// Canvas fill style for feature interiors.
		fillStyle = 'rgba( 255, 255, 255, 0.5 )': string,

		// Overlay opacity (0–1).
		opacity = 1: number,

		// Tint color.
		color = 0xffffff: number | Color,

		// Planar projection frame. If null, cartographic projection is
		// used.
		frame = null: Matrix4,

		// URL rewriting callback.
		preprocessURL = null: function,

		// Use alpha channel as a surface mask.
		alphaMask = false: boolean,

		// Invert the alpha channel.
		alphaInvert = false: boolean,
	}
)
```

## MVTOverlay

_extends [`ImageOverlay`](#imageoverlay)_

Overlay that renders XYZ-template MVT vector tiles on top of 3D tile geometry.
See the [Mapbox Vector Tile specification](https://github.com/mapbox/vector-tile-spec).



### .constructor

```js
constructor(
	{
		// URL template with `{x}`, `{y}`, `{z}` placeholders.
		url?: string,

		// Number of zoom levels.
		levels = 20: number,

		// Projection scheme identifier.
		projection = 'EPSG:3857': string,

		// Canvas resolution for generated tile textures.
		resolution = 512: number,

		// Per-feature style callback. If not provided then no content
		// will draw.
		getStyle?: (
			layerName: string,
			properties: Object | null
		) => VectorTileStyle | null,
	}
)
```

## PMTilesOverlay

_extends [`MVTOverlay`](#mvtoverlay)_

Overlay that renders PMTiles vector or raster data on top of 3D tile geometry.
Projection and zoom levels are read automatically from the PMTiles archive header.

> [!NOTE]
> Direct use of PMTiles requires range requests, which are not automatically cached
> by the browser. It's recommended to implement a service worker to cache response content
> to save bandwidth.


### .constructor

```js
constructor(
	{
		// URL to the `.pmtiles` archive.
		url?: string,

		// Canvas resolution for generated tile textures.
		resolution = 512: number,

		// Per-feature style callback. Only applies to vector archives.
		getStyle?: (
			layerName: string,
			properties: Object | null
		) => VectorTileStyle | null,
	}
)
```

## TiledImageOverlay

_extends [`ImageOverlay`](#imageoverlay)_

Base class for overlays backed by a tiled image source (XYZ, TMS, WMS, WMTS, etc.).
Manages a `TiledImageSource` and a `RegionImageSource` that handles compositing
multiple source tiles into a single texture per 3D tile region.



## DeepZoomOverlay

_extends [`TiledImageOverlay`](#tiledimageoverlay)_

Plugin that renders a Deep Zoom Image (DZI) as a tiled overlay. Only a single embedded "Image" is supported.
See the [Deep Zoom specification](https://learn.microsoft.com/en-us/previous-versions/windows/silverlight/dotnet-windows-silverlight/cc645077(v=vs.95))
and [OpenSeadragon](https://openseadragon.github.io).



### .constructor

```js
constructor(
	{
		// URL to the `.dzi` descriptor file.
		url?: string,
	}
)
```

## GoogleMapsOverlay

_extends [`TiledImageOverlay`](#tiledimageoverlay)_

Overlay that streams Google Maps 2D tile imagery on top of 3D tile geometry using the
Google Maps Tile API.



### .constructor

```js
constructor(
	{
		// Google Maps API key.
		apiToken?: string,

		// Session creation options passed to the Google Maps Tile API
		// when establishing a tile session.
		sessionOptions?: Object,

		// Automatically refresh the session token before it expires.
		autoRefreshToken = false: boolean,

		// URL to a Google logo image. If provided, it is included in
		// the overlay attributions as required by Google's terms of
		// service.
		logoUrl = null: string,

		// Overlay opacity (0–1).
		opacity = 1: number,

		// Tint color.
		color = 0xffffff: number | Color,

		// Planar projection frame. If null, cartographic projection is
		// used.
		frame = null: Matrix4,

		// URL rewriting callback.
		preprocessURL = null: function,

		// Use alpha channel as a surface mask.
		alphaMask = false: boolean,

		// Invert the alpha channel.
		alphaInvert = false: boolean,
	}
)
```

## TMSTilesOverlay

_extends [`TiledImageOverlay`](#tiledimageoverlay)_

Overlay that renders TMS (Tile Map Service) image tiles on top of 3D tile geometry.
See the [TMS specification](https://wiki.osgeo.org/wiki/Tile_Map_Service_Specification).



### .constructor

```js
constructor(
	{
		// URL to the TMS `tilemapresource.xml` descriptor or tile
		// template.
		url?: string,

		// Overlay opacity (0–1).
		opacity = 1: number,

		// Tint color.
		color = 0xffffff: number | Color,

		// Planar projection frame. If null, cartographic projection is
		// used.
		frame = null: Matrix4,

		// URL rewriting callback.
		preprocessURL = null: function,

		// Use alpha channel as a surface mask.
		alphaMask = false: boolean,

		// Invert the alpha channel.
		alphaInvert = false: boolean,
	}
)
```

## WMSTilesOverlay

_extends [`TiledImageOverlay`](#tiledimageoverlay)_

Overlay that renders WMS (Web Map Service) image tiles on top of 3D tile geometry.
See the [WMS specification](https://www.ogc.org/standard/wms/).



### .constructor

```js
constructor(
	{
		// WMS base URL.
		url?: string,

		// WMS layer name.
		layer?: string,

		// Coordinate reference system, e.g. `'EPSG:4326'`.
		crs?: string,

		// Image MIME type, e.g. `'image/png'`.
		format?: string,

		// Tile pixel size.
		tileDimension = 256: number,

		// WMS styles parameter.
		styles?: string,

		// WMS version string.
		version = '1.3.0': string,

		// Whether to request a transparent image.
		transparent = false: boolean,

		// Number of zoom levels.
		levels = 18: number,

		// Content bounding box in radians `[west, south, east,
		// north]`. If null, uses full projection bounds.
		contentBoundingBox = null: Array<number> | null,

		// Overlay opacity (0–1).
		opacity = 1: number,

		// Tint color.
		color = 0xffffff: number | Color,

		// Planar projection frame. If null, cartographic projection is
		// used.
		frame = null: Matrix4,

		// URL rewriting callback.
		preprocessURL = null: function,

		// Use alpha channel as a surface mask.
		alphaMask = false: boolean,

		// Invert the alpha channel.
		alphaInvert = false: boolean,
	}
)
```

## WMTSTilesOverlay

_extends [`TiledImageOverlay`](#tiledimageoverlay)_

Overlay that renders WMTS (Web Map Tile Service) image tiles on top of 3D tile geometry.
Pass a parsed capabilities object from `WMTSCapabilitiesLoader` or provide a URL template
directly. See the [WMTS specification](https://www.ogc.org/standard/wmts/).



### .constructor

```js
constructor(
	{
		// WMTS service URL.
		url?: string,

		// WMTS layer identifier.
		layer?: string,

		// TileMatrixSet identifier (e.g., 'GoogleMapsCompatible',
		// 'EPSG:3857').
		tileMatrixSet?: string,

		// Style identifier.
		style = 'default': string,

		// Output image format (e.g., 'image/png', 'image/jpeg').
		format = 'image/jpeg': string,

		// WMTS dimension values
		dimensions = null: Object<string, (string|number)> | null,

		// Custom TileMatrix identifiers per level
		tileMatrixLabels = null: Array<string> | null,

		// Explicit per-level tile matrix definitions. When provided,
		// `levels` and `tileMatrixLabels` are ignored.
		tileMatrices = null: Array<WMTSTileMatrix> | null,

		// Projection identifier ('EPSG:3857' or 'EPSG:4326'). Defaults
		// to 'EPSG:3857' if not specified.
		projection = null: string | null,

		// Number of zoom levels. Ignored if `tileMatrices` is
		// provided.
		levels = 20: number,

		// Default tile width and height in pixels.
		tileDimension = 256: number,

		// Content bounding box in radians, `[west, south, east,
		// north]`. If null, uses full projection bounds.
		contentBoundingBox = null: Array<number> | null,
	}
)
```

## XYZTilesOverlay

_extends [`TiledImageOverlay`](#tiledimageoverlay)_

Overlay that renders XYZ/Slippy-map image tiles (e.g. OpenStreetMap) on top of 3D tile
geometry. See the [Slippy map tilenames specification](https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames).



### .constructor

```js
constructor(
	{
		// URL template with `{x}`, `{y}`, `{z}` placeholders.
		url?: string,

		// Number of zoom levels.
		levels = 20: number,

		// Tile pixel size.
		tileDimension = 256: number,

		// Projection scheme identifier.
		projection = 'EPSG:3857': string,

		// Overlay opacity (0–1).
		opacity = 1: number,

		// Tint color.
		color = 0xffffff: number | Color,

		// Planar projection frame. If null, cartographic projection is
		// used.
		frame = null: Matrix4,

		// URL rewriting callback.
		preprocessURL = null: function,

		// Use alpha channel as a surface mask.
		alphaMask = false: boolean,

		// Invert the alpha channel.
		alphaInvert = false: boolean,
	}
)
```

## CesiumIonOverlay

_extends [`TiledImageOverlay`](#tiledimageoverlay)_

Overlay that streams imagery from a Cesium Ion asset. Supports Ion-hosted TMS assets as well
as external asset types (Google 2D Maps, Bing Maps) that Ion proxies.



### .constructor

```js
constructor(
	{
		// Cesium Ion API token for authentication.
		apiToken?: string,

		// Cesium Ion asset ID.
		assetId?: number,

		// Automatically refresh the auth token before it expires.
		autoRefreshToken = false: boolean,

		// Overlay opacity (0–1).
		opacity = 1: number,

		// Tint color.
		color = 0xffffff: number | Color,

		// Planar projection frame. If null, cartographic projection is
		// used.
		frame = null: Matrix4,

		// URL rewriting callback.
		preprocessURL = null: function,

		// Use alpha channel as a surface mask.
		alphaMask = false: boolean,

		// Invert the alpha channel.
		alphaInvert = false: boolean,
	}
)
```

## DebugTilesPlugin

Plugin that adds visual debugging aids to a `TilesRenderer`: bounding-volume
helpers (box, sphere, region), tile color modes based on depth/error/distance/load
order, and an unlit rendering mode. Color modes are available via the static
`ColorModes` property.



### .getDebugColor

```js
getDebugColor: ( val: number, target: Color ) => void = ( value, target ) => target.setRGB( value, value, value )
```

Maps a normalized [0, 1] value to a `Color` for debug visualizations. Defaults to
a black-to-white gradient. Replace with a custom function to use a different color
ramp.



### .constructor

```js
constructor(
	{
		// Show OBB bounding-box helpers.
		displayBoxBounds = false: boolean,

		// Show bounding-sphere helpers.
		displaySphereBounds = false: boolean,

		// Show bounding-region helpers.
		displayRegionBounds = false: boolean,

		// Also show ancestor bounding volumes for visible tiles.
		displayParentBounds = false: boolean,

		// Initial tile color mode.
		colorMode = ColorModes.NONE: number,

		// Color mode applied to bounding-volume helpers.
		boundsColorMode = ColorModes.NONE: number,

		// Maximum tree depth for depth-based coloring (`-1` = auto).
		maxDebugDepth = -1: number,

		// Maximum distance for distance-based coloring (`-1` = auto).
		maxDebugDistance = -1: number,

		// Maximum error for error-based coloring (`-1` = auto).
		maxDebugError = -1: number,

		// Callback invoked per-object when `colorMode` is
		// `CUSTOM_COLOR`.
		customColorCallback = null: (
			tile: Object,
			child: Object3D
		) => void,

		// Replace tile materials with unlit `MeshBasicMaterial`.
		unlit = false: boolean,

		// Whether the plugin is active on init.
		enabled = true: boolean,
	}
)
```

### .update

```js
update(): void
```

Applies the current plugin field values to all visible tile geometry. Call this
after modifying properties such as `colorMode`, `displayBoxBounds`, or
`displayParentBounds` when `TilesRenderer.update` is not being called every frame
so changes can be reflected.



## GeneratedSurfacePlugin

Plugin that generates tiled surface geometry from a tiling scheme, optionally loading
image overlay data.

The tiling scheme and projection are derived from a provided overlay.
If the source's projection is cartographic (any EPSG scheme), the plugin supports
both planar and ellipsoidal geometry via the `projection` option.



### .constructor

```js
constructor(
	{
		// Overlay instance to derive the tiling scheme from. When
		// `applyOverlayTexture` is enabled, also used to texture the
		// generated tile meshes.
		overlay = null: ImageOverlay,

		// Display the tiles on the   ellipsoid, on a plane in the
		// source projection, or on a plane in the named projection
		// scheme.
		projection = 'ellipsoid': 'ellipsoid' | 'source' | string,

		// For Mercator ellipsoid mode, snap poles to ±90° lat.
		endCaps = true: boolean,

		// Shift planar tiles so the image is centered at origin.
		center = true: boolean,

		// Apply recommended TilesRenderer settings.
		useRecommendedSettings = true: boolean,

		// Whether to apply the overlay's texture to the generated tile
		// meshes.
		applyOverlayTexture = false: boolean,
	}
)
```

## GLTFCesiumRTCExtension

GLTF loader plugin that applies the [CESIUM_RTC](https://github.com/KhronosGroup/glTF/blob/main/extensions/1.0/Vendor/CESIUM_RTC/README.md)
extension, which offsets the scene position by the RTC center defined in the GLTF
JSON. Register with a `GLTFLoader` via
`loader.register( () => new GLTFCesiumRTCExtension() )`.



## GLTFExtensionsPlugin

Plugin for automatically adding common extensions and loaders for 3D Tiles to the
`GLTFLoader` used for parsing tile geometry. A `DRACOLoader` can be provided to
support loading Draco-compressed point cloud files.



### .constructor

```js
constructor(
	{
		// Enable the `EXT_structural_metadata` and `EXT_mesh_features`
		// extensions.
		metadata = true: boolean,

		// Enable the `CESIUM_RTC` extension.
		rtc = true: boolean,

		// Additional GLTF loader plugins to pass to
		// `GLTFLoader.register`.
		plugins = []: Array,

		// A `DRACOLoader` instance for Draco-compressed geometry.
		dracoLoader = null: Object,

		// A `KTX2Loader` instance for KTX2-compressed textures.
		ktxLoader = null: Object,

		// A `MeshoptDecoder` for Meshopt-compressed meshes.
		meshoptDecoder = null: Object,

		// Automatically dispose the DRACO and KTX loaders on
		// `dispose()`.
		autoDispose = true: boolean,
	}
)
```

## GLTFMeshFeaturesExtension

GLTF loader plugin that parses the [EXT_mesh_features](https://github.com/CesiumGS/glTF/tree/3d-tiles-next/extensions/2.0/Vendor/EXT_mesh_features)
extension and attaches a `MeshFeatures` instance to `mesh.userData.meshFeatures` on
each primitive. Register with a `GLTFLoader` via
`loader.register( () => new GLTFMeshFeaturesExtension() )`.



### .constructor

```js
constructor(
	// The GLTF parser instance provided by the loader.
	parser: Object
)
```

## GLTFStructuralMetadataExtension

GLTF loader plugin that parses the [EXT_structural_metadata](https://github.com/CesiumGS/glTF/tree/3d-tiles-next/extensions/2.0/Vendor/EXT_structural_metadata)
extension and attaches a `StructuralMetadata` instance to `scene.userData.structuralMetadata`
(and to each primitive mesh). Register with a `GLTFLoader` via
`loader.register( () => new GLTFStructuralMetadataExtension() )`.

> [!NOTE]
> 64-bit integer types are not fully supported.


### .constructor

```js
constructor(
	// The GLTF parser instance provided by the loader.
	parser: Object
)
```

## ImageOverlayPlugin

Plugin that composites one or more tiled image overlays onto 3D tile geometry by
generating per-tile textures from image sources (XYZ, TMS, WMTS, WMS, GeoJSON, etc.).
Image sources are added via `addOverlay()` and removed via `deleteOverlay()`.



### .constructor

```js
constructor(
	{
		// Initial image overlay sources to add.
		overlays = []: Array,

		// Resolution of each generated tile texture in pixels.
		resolution = 256: number,

		// Defer overlay textures until a tile is visible; base geometry may display before imagery.
		loadOnVisible = false: boolean,

		// Allow tiles to be split to match image tile boundaries.
		enableTileSplitting = true: boolean,
	}
)
```

### .overlayLoadProgress

```js
overlayLoadProgress: {
	total: number,
	loaded: number,
	noCoverage: number,
	pending: number,
	failed: number,
	fallback: number,
	percent: number,
} | null
```

A snapshot of exact imagery readiness for currently visible, processed tile/overlay pairs
when `loadOnVisible` is enabled. Returns null in the default eager mode.
`loaded` counts exact textures, `noCoverage` counts settled pairs with no imagery,
`pending` counts unfinished pairs, and `failed` counts unresolved failures.
`fallback` is a separate count of pairs temporarily displaying borrowed parent imagery.
`percent` is 0–100: 100 × (loaded + noCoverage) / total; an empty set is 100.
This is not the renderer's geometry-only `loadProgress`, which is unchanged.

Parent fallback is best-effort: it requires cached compatible ancestor imagery covering
the entire child's projected range. Alpha masks, ambiguous cartographic wraparound
ranges, and custom asynchronous lock implementations do not use this fallback.
Exact child imagery still loads when no safe fallback is available.

### .addOverlay

```js
addOverlay(
	// An image overlay instance.
	overlay: ImageOverlay,

	// Draw order for this overlay.
	order = null: number | null
): void
```

Adds an image overlay source to the plugin. The `order` parameter controls the draw
order among overlays; lower values are drawn first. If omitted, the overlay is appended
after all existing overlays.



### .setOverlayOrder

```js
setOverlayOrder(
	// The overlay to reorder.
	overlay: ImageOverlay,

	// New draw order value.
	order: number
): void
```

Updates the draw order for the given overlay.



### .deleteOverlay

```js
deleteOverlay(
	// The overlay to remove.
	overlay: ImageOverlay
): void
```

Removes the given overlay from the plugin.



### .resetFailedOverlays

```js
resetFailedOverlays(): void
```

Retries any overlay texture fetches that previously failed. Successfully loaded textures
are applied to their tiles without requiring a geometry reload. Pairs with the `load-error`
event, which fires on the `TilesRenderer` when an overlay texture fetch fails.



## LoadRegionPlugin

Plugin that restricts tile loading and traversal to one or more geometric regions
(`SphereRegion`, `RayRegion`, `OBBRegion`). Only tiles that intersect an active
region are loaded and refined. Regions marked as masks additionally prevent tiles
outside them from loading.



### .constructor

```js
constructor(
	{
		// Initial set of regions to register. Equivalent to calling
		// `addRegion` for each entry.
		regions = []: Array<BaseRegion>,
	}
)
```

## MeshFeatures

Provides access to `EXT_mesh_features` feature ID data for a single mesh primitive.
Instances are created by `GLTFMeshFeaturesExtension` and attached to
`mesh.userData.meshFeatures`. Use `getFeatures()` or `getFeaturesAsync()` to read
feature IDs at a point on the mesh surface.



### .constructor

```js
constructor(
	// The primitive's buffer geometry.
	geometry: BufferGeometry,

	// All GLTF textures (indexed by feature texture index).
	textures: Array<Texture>,

	// The raw `EXT_mesh_features` extension object for this
	// primitive.
	data: Object
)
```

### .getTextures

```js
getTextures(): Array<Texture>
```

Returns an indexed list of all textures used by features in the extension.



### .getFeatureInfo

```js
getFeatureInfo(): Array<FeatureInfo>
```

Returns the feature ID info for each feature set defined on this primitive.



### .getFeaturesAsync

```js
getFeaturesAsync(
	// Triangle index from a raycast hit.
	triangle: number,

	// Barycentric coordinate of the hit point.
	barycoord: Vector3
): Promise<Array<(number|null)>>
```

Performs the same function as `getFeatures` but reads texture data asynchronously.



### .getFeatures

```js
getFeatures(
	// Triangle index from a raycast hit.
	triangle: number,

	// Barycentric coordinate of the hit point.
	barycoord: Vector3
): Array<(number|null)>
```

Returns the list of feature IDs at the given point on the mesh. Takes the triangle
index from a raycast result and a barycentric coordinate. Results are indexed in the
same order as the feature info returned by `getFeatureInfo()`.



### .dispose

```js
dispose(): void
```

Disposes all textures used by this instance.



## MVTAnnotationsDriver

Bundles the callbacks the "MVTAnnotationsPlugin" needs into a single object. Subclass and override
the methods to customize which features become annotations, their placement priority, per-character
sizing, the displayed text, and how visibility changes are rendered. By default all points of interest
are rendered as circles and labels are rendered as white text with a black outline. Custom implementations
can be used for more sophisticated text rendering, variable font weights based on properties, and custom
icons.



### .needsUpdate

```js
needsUpdate: boolean
```

Set to "true" when the filters or settings have changed to trigger an
update to the annotations in the plugin.



### .group

```js
group: Group
```

Render group for the driver's own three.js objects. The plugin mounts it under
`tiles.group` on `init` unless it has already been parented elsewhere, eg to render
annotations in a separate pass, and removes it on `dispose`; add any objects the
driver draws to it.



### .performSettleRaycast

```js
performSettleRaycast: ( ray: Ray, lat: number, lon: number, target: Vector3 ) => boolean | null
```

Optional callback overriding the default surface raycast used when settling annotations
onto the tile geometry, letting the caller analyze the hits and return a better point.
Leave null to use the plugin's default raycasting.



### .sampleCartographicElevation

```js
sampleCartographicElevation: ( lat: number, lon: number ) => number | null | null
```

Optional callback used to settle annotations by sampling elevations directly, which is
much faster than raycasting. Takes precedence over any registered plugin providing
"sampleCartographicElevation" while "performSettleRaycast" takes precedence over both.
Leave null to use the plugin's default behavior.



### .filterAnnotation

```js
filterAnnotation(
	// The MVT layer name the feature belongs to.
	layer: string,

	// The feature's property map.
	properties: Object,

	// The MVT geometry type: `1` = point, `2` = line, `3` =
	// polygon.
	type: number
): boolean
```

Whether an MVT feature should be included as an annotation.



### .getAnnotationRank

```js
getAnnotationRank(
	// The annotation to prioritize.
	annotation: Object
): number
```

Placement priority for an annotation. Lower values are placed first and win collisions.
Values are clamped to the [ 0, 4095 ] integer range.



### .measureChar

```js
measureChar(
	// The character to measure.
	char: string,

	// The layer associated with the text.
	layer: layer,

	// The properties associated with the text.
	properties: Object
): number
```

Advance width of a single character, in pixels, used to space glyphs along text labels.



### .getText

```js
getText(
	// The feature's property map.
	properties: Object
): string
```

The string a line / road annotation should display for the given feature.



### .isAnnotationEnabled

```js
isAnnotationEnabled(
	// The MVT layer name the feature belongs to.
	layer: string,

	// The feature's property map.
	properties: Object,

	// The MVT geometry type: `1` = point, `2` = line.
	type: number
): boolean
```

Whether a parsed annotation should currently be displayed. Unlike `filterAnnotation` which
decides what is parsed once.



### .getStyle

```js
getStyle(
	// The MVT layer name the feature belongs to.
	layer: string,

	// The feature's property map.
	properties: Object
): VectorTileStyle | null
```

The style of a building, which is generated from each polygon feature that `filterAnnotation`
includes.



### .onPointsUpdate

```js
onPointsUpdate(
	// Point annotations that became visible this frame.
	added: Array<Object>,

	// Point annotations that became hidden this frame.
	removed: Array<Object>
): void
```

Called each frame with the point ( PoI ) annotations whose visibility changed, for the caller
to render.



### .onLabelsUpdate

```js
onLabelsUpdate(
	// Label annotations that became visible this frame.
	added: Array<Object>,

	// Label annotations that became hidden this frame.
	removed: Array<Object>
): void
```

Called each frame with the line / label annotations whose visibility changed, for the caller
to render.



### .dispose

```js
dispose(): void
```

Releases any resources the driver created (geometries, materials, textures, etc.). Called by
the plugin from its own `dispose`.



## MVTAnnotationsPlugin

Plugin that extracts point features from an MVT overlay and manages their screen-space
occupation, preventing label crowding via a hierarchical lock system and raycasted depth
placement. Rendering is left entirely to the caller via the driver's `onPointsUpdate` /
`onLabelsUpdate`.



### .maxSettleTimeMs

```js
maxSettleTimeMs: number = 1
```

Time budget in milliseconds per frame for settling annotations onto the tile geometry.



### .maxOccupancyUpdateTimeMs

```js
maxOccupancyUpdateTimeMs: number = 0.5
```

Time budget in milliseconds per frame for the sliced occupancy layout pass.



### .maxParseTimeMs

```js
maxParseTimeMs: number = 1
```

Time budget in milliseconds per frame for parsing toggled vector tiles into annotations.



### .horizonCutoff

```js
horizonCutoff: number = 0.1
```

Hides annotations once `dot( surface normal, direction to camera )` falls below this, removing
those near the horizon. Raise it to display annotations closer, set it to 0 to disable.



### .resolution

```js
resolution: number | null = 50
```

Target resolution used when selecting the vector tile level to load. Lower values load
coarser tiles with fewer annotations. Set to null to use the overlay resolution.



### .useIdleCallback

```js
useIdleCallback: boolean = true
```

Whether pending annotation work is additionally processed in idle callbacks between frames.



### .constructor

```js
constructor(
	{
		// The `PMTilesOverlay` (or compatible overlay) whose tile
		// content is parsed for point features.
		overlay: Object,

		// Initial camera. Can be updated with `setCamera()`.
		camera = null: Camera,

		// Supplies the annotation callbacks: feature filtering,
		// placement priority, per-character sizing, and render
		// updates. Cannot be changed once initialized.
		driver?: MVTAnnotationsDriver,

		// Target resolution used when selecting the vector tile level
		// to load. This is equivalent to "resolution" value in
		// ImageOverlayPlugin used to drive loaded levels of detail for
		// the overlays. Lower values load coarser tiles with fewer
		// annotations, independently of the shared overlay's own
		// resolution. Set to null to use the overlay resolution.
		resolution = 50: number | null,
	}
)
```

## MVTGlyphAtlasTexture

_extends `CanvasTexture`_

A canvas texture that manages a grid of fixed-size slots, each holding a rendered glyph or icon.
Slots are addressed by string key and can be drawn with text, images, or paths.



### .isFull

```js
isFull: boolean
```

Returns true when all slots are allocated.



### .capacity

```js
capacity: number
```

Returns the total number of icons that can be added to the atlas.



### .count

```js
count: number
```

Returns the number of icons currently used.



### .constructor

```js
constructor(
	// Maximum number of slots in the atlas.
	slotCount = 32: number,

	// Width and height of each slot in pixels.
	slotSize = 64: number
)
```

### .keys

```js
keys(): void
```

Returns the keys associated with all glyphs.



### .has

```js
has( key: string ): boolean
```

Returns true if key has an allocated slot.



### .get

```js
get( key: string ): Object | null
```

Returns the slot bounds `{ x, y, w, h }` for key, or null if not allocated.



### .getSlotSize

```js
getSlotSize( target: Vector2 ): Vector2
```

Returns the UV bounds of a slot for key in GPU texture space (flipY applied),
or null if not allocated.



### .getUV

```js
getUV( key: string ): Object | null
```

Returns the UV bounds of the slot for key in GPU texture space (flipY applied),
or null if not allocated. x/y is the top-left corner; w/h is the slot size in UV units.



### .drawChar

```js
drawChar(
	key: string,

	// The character to draw.
	char: string,

	{
		// CSS font string (e.g. `'bold 48px sans-serif'`).
		font = '': string,

		// CSS fill color.
		color = 'white': string,

		// CSS stroke color drawn under the fill, or null to skip the
		// stroke.
		strokeStyle = null: string | null,

		// Stroke width in atlas pixels.
		strokeWidth = 1: number,
	}
): Object
```

Renders a single character in the slot, centered on its text metrics bounding box.



### .measureChar

```js
measureChar( char: string, font: string ): TextMetrics
```

Function that returns a text metrics object for the given character rendered with
the provided set of styles.



### .drawImage

```js
drawImage(
	key: string,
	image: HTMLImageElement | HTMLCanvasElement | ImageBitmap
): Object
```

Draws a `CanvasImageSource` into the slot, scaled to fit.



### .drawPath

```js
drawPath(
	key: string,
	path2D: Path2D,
	{
		// CSS fill color, or null to skip fill.
		fillStyle = null: string | null,

		// CSS stroke color, or null to skip stroke.
		strokeStyle = null: string | null,

		// Stroke width in pixels.
		lineWidth = 1: number,
	}
): Object
```

Renders a `Path2D` into the slot. Path coordinates are slot-local (origin at top-left).



### .drawSVG

```js
drawSVG(
	key: string,
	svgText: string,
	{
		// CSS fill color, or null to skip fill.
		fillStyle = 'white': string | null,

		// CSS stroke color, or null to skip stroke.
		strokeStyle = null: string | null,

		// Visible stroke width in atlas pixels.
		strokeWidth = 1: number,

		// Fraction of the slot size the icon occupies (0–1).
		iconScale = 1: number,
	}
): Object
```

Parses an SVG string and renders its paths into a slot, scaled to fit.



### .release

```js
release( key: string ): void
```

Frees the slot for key, returning it to the pool for reuse.



### .resize

```js
resize(
	// New maximum slot count.
	slotCount: number,

	// New slot size in pixels. Defaults to current size.
	slotSize: number
): void
```

Resizes the atlas, copying existing slot content to their new positions.



### .clear

```js
clear(): void
```

Clears all slots and resets the atlas to empty.



## MVTGlyphs

_extends `Group`_

Base object that renders a batch of glyphs from a shared `MVTGlyphAtlasTexture`, fading each item
in and out. Manages the geometry and two child draws sharing it: an opaque pass and a transparent
"draw through" pass, combined per `drawMode`.



### .DrawMode

```js
DrawMode: MVTDrawModeEnum
```

The draw modes assignable to `drawMode`.



### .size

```js
size: number
```

Glyph size in pixels.



### .glyphAtlas

```js
glyphAtlas: MVTGlyphAtlasTexture
```

The texture atlas used for rendering glyphs.



### .drawMode

```js
drawMode: number
```

How glyphs interact with the depth buffer; one of `MVTGlyphs.DrawMode`.



### .fadeInDuration

```js
fadeInDuration: number
```

Seconds a glyph takes to fade in.



### .fadeOutDuration

```js
fadeOutDuration: number
```

Seconds a glyph takes to fade out.



### .drawThroughOpacity

```js
drawThroughOpacity: number
```

Opacity of the ghosted, drawThrough glyphs in the `DRAW_THROUGH` draw mode.



### .dispose

```js
dispose(): void
```

Disposes the glyph atlas, geometry, and materials.



## MVTIconGlyphs

_extends [`MVTGlyphs`](#mvtglyphs)_

Renders one icon glyph per point annotation. Each item's atlas key comes from `getKind`, or
`fallback` when that key isn't in the atlas.



### .getKind

```js
getKind: ( layer: string, properties: Object ) => string | null
```

Chooses the atlas key to draw for each point.



### .fallback

```js
fallback: string | null
```

Atlas key used when `getKind`'s result isn't present in the atlas ( null draws nothing ).



### .constructor

```js
constructor(
	{
		// Chooses the atlas key to draw for each point.
		getKind?: (
			layer: string,
			properties: Object
		) => string | null,

		// Atlas key drawn when `getKind`'s result is missing from the
		// atlas; null draws nothing.
		fallback = null: string | null,

		// Glyph size in pixels.
		size = 18: number,

		// Atlas slot size in pixels (defaults to `18 *
		// devicePixelRatio`).
		glyphSize?: number,

		// Initial atlas slot capacity.
		slotCount = 64: number,
	}
)
```

## MVTLabelGlyphs

_extends [`MVTGlyphs`](#mvtglyphs)_

Renders text labels one glyph per character, laid out along each annotation's path. Characters are
rasterized into the atlas on demand, so a label's text may change at any time.



### .constructor

```js
constructor(
	{
		// Glyph size in pixels.
		size = 16: number,

		// Atlas slot size in pixels (defaults to `16 *
		// devicePixelRatio`).
		glyphSize?: number,

		// Initial atlas slot capacity ( grows as needed ).
		slotCount = 64: number,

		// Explicit CSS font string; overrides `fontFamily`.
		font = null: string | null,

		// Font family used to build the CSS font when `font` isn't
		// given.
		fontFamily = 'sans-serif': string,

		// Outline color drawn under each glyph.
		strokeStyle = 'black': string,

		// Outline width in atlas pixels ( 0 disables the outline ).
		strokeWidth = 0: number,
	}
)
```

### .reset

```js
reset(): void
```

Resets the cached glyphs content. Used when changing fonts or styles.



### .measureChar

```js
measureChar(
	// The character to measure.
	char: string
): number
```

Advance width of `char` in the label's size units, cached per character.



## PointCloudEffectsPlugin

Plugin that applies display settings and eye dome lighting to loaded point content. Eye dome
lighting renders the points to a depth target first so each point can compare itself against
its neighbors as it rasterizes, shading silhouettes and creases.

With `adaptivePointSize`, points of implicit ADD octree tilesets with a box root volume are
sized by the deepest active tile at their position, so a parent's points shrink once its
children load. The root's geometric error is used as the point spacing, halving per level.
Geometric error isn't a true point spacing, so adjust `pointScale` if gaps appear. Override
`getAdaptiveSizeRoot` and `getAdaptiveSizeOctant` to support other octrees.

All the options below can be adjusted after construction.



### .constructor

```js
constructor(
	{
		// Shape of the point sprites.
		pointShape = 'round': 'square' | 'round' | 'sphere',

		// Smallest point size in pixels.
		minPointSize = 2: number,

		// Largest projected size in pixels of an attenuated point.
		// Zero disables the cap.
		maxPointSize = 50: number,

		// Eye dome lighting falloff rate. Zero disables the effect and
		// skips its depth pre-pass.
		edlStrength = 0: number,

		// Radius of the eye dome lighting neighbor ring in css pixels,
		// scaled by the renderer pixel ratio so the effect looks the
		// same on every display.
		edlRadius = 1.4: number,

		// Color points by the node they are sized by, that node's
		// depth, or the tile they came from.
		debugColorMode = 'none': 'none' | 'node' | 'depth' | 'tile',

		// Size the points of implicit ADD octree tilesets by the
		// deepest active tile at their position.
		adaptivePointSize = false: boolean,

		// Multiplier on the point spacing used for adaptive point
		// sizes.
		pointScale = 1: number,
	}
)
```

### .getAdaptiveSizeRoot

```js
getAdaptiveSizeRoot( tile: Object ): Object | null
```

Returns the root of the octree a tile is sized against when `adaptivePointSize` is enabled,
or null if the tile is not part of one. By default the root of an implicit ADD octree with a
box bounding volume. The root's bounding box is the octree's extent and its geometric error
the point spacing at the top level.



### .getAdaptiveSizeOctant

```js
getAdaptiveSizeOctant( tile: Object ): string | null
```

Returns the octant path of a tile in its octree, one digit per level from the top with the
octant as `4·x + 2·y + z`, or null if the tile is not a node of it.



## PotreePlugin

Plugin that adds support for Potree point cloud datasets (v1.x and v2.0).

Builds a synthetic additive-refinement tileset and streams point cloud nodes on demand. By
default each point is sized by the deepest active node at its position, resolved in the vertex
shader against a texture encoding the active node hierarchy.

Extends PointCloudEffectsPlugin, so the point shape, size clamping, eye dome lighting, adaptive
point size and debug color options are available here too.



### .constructor

```js
constructor(
	// PointCloudEffectsPlugin options plus the ones below.
	{
		// Url of the dataset metadata file, `cloud.js` for v1 or
		// `metadata.json` for v2. Falls back to `tiles.rootURL`.
		url = null: string | null,

		// Size each point by the deepest active node at its position.
		// When disabled each node's points are sized by its own point
		// spacing.
		adaptivePointSize = true: boolean,

		// Whether to set the renderer error target to a value suited
		// to point spacing based geometric error.
		useRecommendedSettings = true: boolean,
	}
)
```

## QuantizedMeshPlugin

Plugin that adds support for the Cesium quantized-mesh terrain format. Fetches the
`layer.json` descriptor from the tileset root and dynamically generates 3D Tiles
tile content from quantized-mesh buffers.



### .constructor

```js
constructor(
	{
		// Apply recommended error and fetch settings for terrain.
		useRecommendedSettings = true: boolean,

		// Override skirt length in metres; defaults to tile geometric
		// error.
		skirtLength = null: number | null,

		// Blend skirt normals with tile surface for smoother edges.
		smoothSkirtNormals = true: boolean,

		// Compute vertex normals for the terrain mesh.
		generateNormals = true: boolean,

		// Generate a solid closed mesh (adds a bottom cap).
		solid = false: boolean,
	}
)
```

## ReorientationPlugin

Plugin for automatically re-orienting and re-centering the tileset to make it visible
near the origin and facing the right direction. If `lat`/`lon` are provided the
tileset is placed at that geographic location; otherwise the plugin tries to determine
if the tileset is on the globe surface and estimates the coordinates. If no coordinates
can be determined the tileset is oriented so the given `up` axis aligns to three.js' +Y.



### .constructor

```js
constructor(
	{
		// Latitude in radians of the surface point to orient to
		// (requires `lon`).
		lat = null: number | null,

		// Longitude in radians of the surface point to orient to
		// (requires `lat`).
		lon = null: number | null,

		// Height in metres above the ellipsoid surface.
		height = 0: number,

		// Axis to orient toward three.js +Y when no lat/lon is
		// available. Valid values are `±x`, `±y`, `±z`.
		up = '+z': string,

		// Whether to reposition the tileset to the origin.
		recenter = true: boolean,

		// Azimuth rotation in radians.
		azimuth = 0: number,

		// Elevation rotation in radians.
		elevation = 0: number,

		// Roll rotation in radians.
		roll = 0: number,
	}
)
```

### .transformLatLonHeightToOrigin

```js
transformLatLonHeightToOrigin(
	// Latitude in radians.
	lat: number,

	// Longitude in radians.
	lon: number,

	// Height in metres above the ellipsoid surface.
	height = 0: number,

	// Azimuth rotation in radians.
	azimuth = 0: number,

	// Elevation rotation in radians.
	elevation = 0: number,

	// Roll rotation in radians.
	roll = 0: number
): void
```

Centers the tileset such that the given coordinates are positioned at the origin
with X facing west and Z facing north.



## StructuralMetadata

Provides access to `EXT_structural_metadata` property tables, property textures, and
property attributes for a GLTF scene or primitive. Instances are created by
`GLTFStructuralMetadataExtension` and attached to `scene.userData.structuralMetadata`
and `mesh.userData.structuralMetadata`.



### .constructor

```js
constructor(
	// The root `EXT_structural_metadata` extension object.
	definition: Object,

	// Loaded GLTF textures referenced by property textures.
	textures: Array<Texture>,

	// Loaded GLTF buffer views referenced by property tables.
	buffers: Array<ArrayBuffer>,

	// Per-primitive metadata indices (property texture / attribute
	// refs).
	nodeMetadata = null: Object | null,

	// The three.js object associated with `nodeMetadata`.
	object = null: Object3D | null
)
```

### .getPropertyTableData

```js
getPropertyTableData(
	// Table index or array of table indices.
	tableIndices: number | Array<number>,

	// Row ID or array of row IDs.
	ids: number | Array<number>,

	// Optional target object or array to write into.
	target = null: Object | Array | null
): Object | Array
```

Returns data from one or more property tables. Pass a single table index and row ID to
get one object, or parallel arrays of table indices and row IDs to get an array of
results. Each returned object conforms to the structure class referenced in the schema.



### .getPropertyTableInfo

```js
getPropertyTableInfo(
	tableIndices = null: Array<number> | null
): Array<{name: string, className: string}> | Object
```

Returns name and class information for one or more property tables. Defaults to all
tables when `tableIndices` is `null`.



### .getPropertyTextureData

```js
getPropertyTextureData(
	// Triangle index from a raycast hit.
	triangle: number,

	// Barycentric coordinate of the hit point.
	barycoord: Vector3,

	// Optional target array to write into.
	target = []: Array
): Array
```

Returns data from property textures at the given point on the mesh. Takes the triangle
index and barycentric coordinate from a raycast result. See `MeshFeatures.getFeatures`
for how to obtain these values.



### .getPropertyTextureDataAsync

```js
async getPropertyTextureDataAsync(
	// Triangle index from a raycast hit.
	triangle: number,

	// Barycentric coordinate of the hit point.
	barycoord: Vector3,

	// Optional target array to write into.
	target = []: Array
): Promise<Array>
```

Returns the same data as `getPropertyTextureData` but performs texture reads
asynchronously.



### .getPropertyTextureInfo

```js
getPropertyTextureInfo(
): Array<{name: string, className: string, properties: Object}>
```

Returns information about the property texture accessors, including their class names
and per-property channel/texcoord mappings.



### .getPropertyAttributeData

```js
getPropertyAttributeData(
	// Vertex index.
	attributeIndex: number,

	// Optional target array to write into.
	target = []: Array
): Array
```

Returns data stored as property attributes for the given vertex index.



### .getPropertyAttributeInfo

```js
getPropertyAttributeInfo(): Array<{name: string, className: string}>
```

Returns name and class information for all property attribute accessors.



### .dispose

```js
dispose(): void
```

Disposes all texture, table, and attribute accessors.



## TerrainRGBMeshPlugin

Generates terrain tiles from raster Terrain-RGB elevation tiles. Each tile is a smooth surface
mesh displaced on the GPU with the tile's elevation texture, so elevation scale and seam updates
only require texture changes.

> [!NOTE]
> Enabling frustum culling on the tile meshes is not supported since the geometry bounds do not
> include the gpu displacement. Culling is handled by the tile traversal.

> [!NOTE]
> Debug bounding volume visualizations, such as those from DebugTilesPlugin, may not display
> correctly after changing the height scale since they are not rebuilt when the tile bounding
> volumes update.

> [!WARNING]
> Raycast hits do not report triangle indices: `faceIndex` and `face.a`, `face.b`, and `face.c`
> are `null` since the tiles are raycast with a separate mesh.


### .constructor

```js
constructor(
	{
		// XYZ url template, e.g. `.../{z}/{x}/{y}.png`.
		url: string,

		// Source tile pixel size.
		tileDimension = 256: number,

		// Highest zoom level the source provides.
		maxZoom = 15: number,

		// Factor applied to the meter elevations. A pure vertical  
		// exaggeration on the ellipsoid, while planar projections need
		// the meters-to-world conversion   folded in. Can be adjusted
		// dynamically.
		heightScale = 1: number,

		// Overlay used to texture the tiles when  
		// `applyOverlayTexture` is enabled.
		overlay = null: ImageOverlay,

		// Whether to apply the overlay texture.
		applyOverlayTexture = false: boolean,

		// Render the tiles without lighting or terrain normals.
		unlit = false: boolean,

		// Display the tiles on the   ellipsoid, on a plane in the
		// source projection, or on a plane in the named projection
		// scheme.
		projection = 'ellipsoid': 'ellipsoid' | 'source' | string,

		// Snap poles to ±90° lat.
		endCaps = true: boolean,

		// Apply recommended TilesRenderer settings.
		useRecommendedSettings = true: boolean,
	}
)
```

### .sampleCartographicElevation

```js
sampleCartographicElevation(
	// Latitude in radians.
	lat: number,

	// Longitude in radians.
	lon: number
): number | null
```

Samples the loaded elevation data at the given cartographic point using the finest loaded
texture covering it. The height scale is applied so the result matches the displaced surface.



## TerrariumMeshPlugin

_extends [`TerrainRGBMeshPlugin`](#terrainrgbmeshplugin)_

[TerrainRGBMeshPlugin](#terrainrgbmeshplugin) for the Terrarium encoding.



## TileCompressionPlugin

Plugin that processes tile geometry buffer attributes into smaller data types on load
and disables texture mipmaps to save memory. Can reduce geometry memory footprint by
more than half and texture memory by around a third. Note that the default attribute
size when compression is enabled is fairly aggressive and may cause visual artifacts.



### .constructor

```js
constructor(
	{
		// Generate vertex normals if absent.
		generateNormals = false: boolean,

		// Disable mipmap generation on tile textures.
		disableMipmaps = true: boolean,

		// Compress index buffers to the smallest fitting integer type.
		compressIndex = true: boolean,

		// Compress normal attributes.
		compressNormals = false: boolean,

		// Compress UV attributes.
		compressUvs = false: boolean,

		// Compress position attributes.
		compressPosition = false: boolean,

		// Target type for UV compression.
		uvType = Int8Array: TypedArrayConstructor,

		// Target type for normal compression.
		normalType = Int8Array: TypedArrayConstructor,

		// Target type for position compression.
		positionType = Int16Array: TypedArrayConstructor,
	}
)
```

## TileFlatteningPlugin

Plugin that flattens tile geometry vertices onto the surface of one or more mesh
"shapes", useful for placing flat terrain overlays or cutting roads into terrain.
Shapes are added via `addShape()` and removed via `deleteShape()` or `clearShapes()`.



### .hasShape

```js
hasShape( mesh: Object3D ): boolean
```

Returns whether the given object has already been added as a shape.



### .addShape

```js
addShape(
	// The shape mesh to flatten tile vertices onto.
	mesh: Object3D,

	// Direction to cast rays when flattening (default downward
	// along -Z).
	direction: Vector3,

	{
		// Maximum distance from the shape surface within which
		// vertices are flattened. `Infinity` always flattens; `0`
		// never flattens.
		threshold = Infinity: number,
	}
): void
```

Adds the given mesh as a flattening shape. All coordinates must be in the tileset's local
frame. Throws if the shape has already been added.



### .updateShape

```js
updateShape( mesh: Object3D ): void
```

Notifies the plugin that a shape's geometry or transform has changed and tile
flattening needs to be regenerated.



### .deleteShape

```js
deleteShape( mesh: Object3D ): boolean
```

Removes the given shape and triggers tile regeneration.



### .clearShapes

```js
clearShapes(): void
```

Removes all shapes and resets flattened tiles to their original positions.



## TilesetMetadataPlugin

Plugin that reads the 3D Tiles 1.1 metadata stored in tileset JSON: tileset, tile, content and
group metadata conforming to the tileset's metadata schema. Group metadata is returned merged
with the content metadata by `getContentMetadata`. Values are resolved against the
schema class definitions, applying "noData", "default", "normalized", "offset", and "scale".
Vectors and matrices are returned as three.js vectors and matrices, and enums as their names.
Missing values without a "default" resolve to the type's zero value, like the glTF metadata
accessors.

Register the plugin before the tileset loads so a schema referenced with "schemaUri" loads before
the tiles of its tileset are added. When registered later, the tilesets that have already loaded
are read from then on, and until such a schema has loaded the metadata functions throw for the tiles
of its tileset. If a schema fails to load, a `load-error` event is dispatched on the `TilesRenderer`
with the tile that references the tileset (or `null` for the root tileset), the `tileset`, the `error`,
and the schema `url`, and the metadata functions throw for the tiles of that tileset.

> [!NOTE]
> Metadata stored in implicit tiling subtrees and the metadata of tiles with multiple contents are not
> supported yet. Metadata semantics, like "TILE_BOUNDING_BOX", are returned as values but are not applied
> to the tiles.

```js
const metadata = new TilesetMetadataPlugin();
tiles.registerPlugin( metadata );

tiles.addEventListener( 'load-model', ( { tile } ) => {

    const tileMetadata = metadata.getTileMetadata( tile );

} );
```

### .getTilesetMetadata

```js
getTilesetMetadata(
	// Defaults to the root tile of the root tileset.
	tile = null: Tile | null,

	// Object to store the property values in.
	target = {}: Object
): Object | null
```

Returns the tileset metadata of the tileset that the given tile belongs to, or `null` if there is none.



### .getTileMetadata

```js
getTileMetadata(
	tile: Tile,

	// Object to store the property values in.
	target = {}: Object
): Object | null
```

Returns the metadata of the given tile, or `null` if there is none.



### .getContentMetadata

```js
getContentMetadata(
	tile: Tile,

	// Object to store the property values in.
	target = {}: Object
): Object | null
```

Returns the metadata of the tile's content merged on top of the metadata of the group the content
belongs to, or `null` if there is neither.

> [!WARNING]
> Group values are shadowed by content values for properties with the same name, including when the
> content class defines a property that the content does not set, which then resolves to the content class default.


### .getStatistics

```js
getStatistics(
	// Defaults to the root tile of the root tileset.
	tile = null: Tile | null
): Object | null
```

Returns the metadata statistics of the tileset that the given tile belongs to, or `null` if there are none.



## TilesetValidationPlugin

Plugin that validates tile geometry containment on load. For each loaded tile it checks that
all mesh vertices lie within the tile's bounding volume and within the parent tile's bounding
volume, logging a warning for any violations. Intended for debugging only.



### .constructor

```js
constructor(
	{
		// Whether the plugin is active on init.
		enabled = true: boolean,
	}
)
```

## TilesFadePlugin

Plugin that overrides material shaders to fade tile geometry in and out as tile LODs
change, preventing pop-in. Dispatches `fade-change`, `fade-start`, and `fade-end`
events on the `TilesRenderer` during animation — use these when doing on-demand
rendering. Works alongside `BatchedTilesPlugin` when present.



### .constructor

```js
constructor(
	{
		// Time in milliseconds for a tile to fully fade in or out.
		fadeDuration = 250: number,

		// Maximum simultaneous fade-out tiles. If exceeded, tiles pop
		// instead of fading.
		maximumFadeOutTiles = 50: number,

		// Whether root-level tiles fade in on their first appearance.
		fadeRootTiles = false: boolean,
	}
)
```

## UnloadTilesPlugin

Plugin that unloads geometry, textures, and materials of any given tile when its
visibility changes to non-visible, freeing GPU memory. The model data still exists on
the CPU until it is completely removed from the cache, allowing it to be re-uploaded
without re-fetching.



### .estimatedGpuBytes

```js
estimatedGpuBytes: number
```

The number of bytes currently uploaded to the GPU for rendering. Compare to
`lruCache.cachedBytes` which reports all downloaded bytes including those not
yet on the GPU.



### .constructor

```js
constructor(
	{
		// Milliseconds to wait after a tile is hidden before freeing
		// its GPU data. Useful to avoid thrashing when the camera is
		// moving.
		delay = 0: number,

		// Target GPU byte budget to unload down to. `0` means unload
		// with no budget limit.
		bytesTarget = 0: number,
	}
)
```

## UpdateOnChangePlugin

Plugin that skips `TilesRenderer.update()` calls when nothing has changed — no camera
movement, no new tiles loaded, and no explicit `needsUpdate` flag set. Useful for
event-driven renderers that only render on demand.



## WMSCapabilitiesLoader

_extends [`LoaderBase`](../../core/renderer/API.md#loaderbase)_

Loader that fetches and parses a WMS `GetCapabilities` XML document into a structured
JavaScript object. The result can be used to configure `WMSImageSource`.

The parsed result has the shape:
```
{
  version: string,
  service: { name, title, abstract, keywords, maxWidth, maxHeight, layerLimit },
  layers: [ { name, title, abstract, queryable, opaque, keywords, crs,
              boundingBoxes, contentBoundingBox, styles, subLayers } ],
  request: { [operationName]: { formats, dcp, href } },
}
```
`contentBoundingBox` and `boundingBoxes[].bounds` are `[ minLon, minLat, maxLon, maxLat ]`
in radians.



### .constructor

```js
constructor( manager: LoadingManager )
```

## WMTSCapabilitiesLoader

_extends [`LoaderBase`](../../core/renderer/API.md#loaderbase)_

Loader that fetches and parses a WMTS `GetCapabilities` XML document into a structured
JavaScript object. The result can be used to configure `WMTSImageSource`.

The parsed result has the shape:
```
{
  serviceIdentification: { title, abstract, serviceType, serviceTypeVersion },
  tileMatrixSets: [ { identifier, title, abstract, supportedCRS, tileMatrices } ],
  layers: [ { title, identifier, format, boundingBox, dimensions, styles,
              resourceUrls, tileMatrixSetLinks, tileMatrixSets } ],
}
```
Bounding box `bounds` arrays are in `[ minLon, minLat, maxLon, maxLat ]` order in radians.



### .constructor

```js
constructor( manager: LoadingManager )
```

## FeatureInfo



### .label

```js
label: string | null
```

### .propertyTable

```js
propertyTable: string | null
```

### .nullFeatureId

```js
nullFeatureId: number | null
```

### .texture

```js
texture?: Object
```

## MVTDrawModeEnum



### .OBSCURED

```js
OBSCURED: number
```

Depth-tested, so glyphs are hidden where behind terrain.

### .DRAW_THROUGH

```js
DRAW_THROUGH: number
```

Visible parts drawn opaque, parts behind terrain ghosted on top.

### .OVERLAY

```js
OVERLAY: number
```

Always drawn on top of everything.

## VectorTileStyle



### .fill

```js
fill = '#cccccc': string
```

CSS fill color.

### .stroke

```js
stroke = 'transparent': string
```

CSS stroke color.

### .strokeWidth

```js
strokeWidth = 1: number
```

Stroke width in pixels.

### .radius

```js
radius = 2: number
```

Point radius in pixels.

### .order

```js
order = 0: number
```

Layer draw order; lower values are drawn first.

### .visible

```js
visible = true: boolean
```

Whether the feature is rendered.

### .height

```js
height = 10: number
```

Height in meters a building is extruded to.

### .minHeight

```js
minHeight = 0: number
```

Height in meters a building is extruded from.

### .baseFill

```js
baseFill?: string
```

CSS color of a building's walls at the ground, which fade to `fill` at the top. Defaults to white.

## WMTSTileMatrix



### .identifier

```js
identifier: string
```

TileMatrix identifier (e.g., 'Level0', 'EPSG:3857:0').

### .matrixWidth

```js
matrixWidth: number
```

Number of tile columns at this level.

### .matrixHeight

```js
matrixHeight: number
```

Number of tile rows at this level.

### .tileWidth

```js
tileWidth?: number
```

Tile width in pixels (defaults to tileDimension).

### .tileHeight

```js
tileHeight?: number
```

Tile height in pixels (defaults to tileDimension).

### .tileBounds

```js
tileBounds: Array<number>
```

Tile grid bounds in radians `[west, south, east, north]`.
  Required because the actual coverage depends on TopLeftCorner and ScaleDenominator
  from the capabilities XML and cannot be computed from grid dimensions alone.
