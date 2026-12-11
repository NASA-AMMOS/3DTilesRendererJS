import { WGS84_RADII } from '3d-tiles-renderer/core';
import { Ellipsoid } from './Ellipsoid.js';

/**
 * Ellipsoid instance representing the WGS84 reference ellipsoid used to model the Earth.
 * @type {Ellipsoid}
 * @ignore
 */
export const WGS84_ELLIPSOID = new Ellipsoid( ...WGS84_RADII );
WGS84_ELLIPSOID.name = 'WGS84 Earth';
