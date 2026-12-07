import { ResourceTrackerBase } from '3d-tiles-renderer/core';
import { estimateBytesUsed } from 'three/addons/utils/BufferGeometryUtils.js';
import { getTextureByteLength } from './MemoryUtils.js';

export class ResourceTracker extends ResourceTrackerBase {

	getResourceBytes( resource ) {

		if ( resource.isBufferGeometry ) {

			return estimateBytesUsed( resource );

		}

		if ( resource.isTexture ) {

			return getTextureByteLength( resource );

		}

		return super.getResourceBytes( resource );

	}

	disposeResource( resource ) {

		if ( resource.isTexture && resource.image instanceof ImageBitmap ) {

			resource.image.close();

		}

		super.disposeResource( resource );

	}

}
