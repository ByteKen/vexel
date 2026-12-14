import { describe, expect, it } from 'vitest';
import {
  RADIAL_DEADZONE_R,
  RADIAL_OUTER_R,
  buildSectorArcPath,
  clampRadialCenter,
  computeRadialSlots,
  hitTestRadialSector,
} from '@/components/features/chart/radial-menu-utils';

describe('radial-menu-utils', () => {
  it('places slot 0 at 12 oclock and aligns 8 slices on compass bearings', () => {
    const slots = computeRadialSlots(8);
    expect(slots).toHaveLength(8);
    expect(slots[0].midDeg).toBe(-90);
    expect(slots[0].x).toBeCloseTo(0, 4);
    expect(slots[0].y).toBeLessThan(0);
    expect(slots[2].midDeg).toBe(0);
    expect(slots[4].midDeg).toBe(90);
    expect(slots[6].midDeg).toBe(180);
  });

  it('respects center dead-zone and supports infinite outer flick reach', () => {
    expect(hitTestRadialSector(0, 0, 8)).toBe(-1);
    expect(hitTestRadialSector(RADIAL_DEADZONE_R - 5, 0, 8)).toBe(-1);
    // North -> slot 0, East -> slot 2, South -> slot 4, West -> slot 6 even 500px out
    expect(hitTestRadialSector(0, -500, 8)).toBe(0);
    expect(hitTestRadialSector(500, 0, 8)).toBe(2);
    expect(hitTestRadialSector(0, 500, 8)).toBe(4);
    expect(hitTestRadialSector(-500, 0, 8)).toBe(6);
  });

  it('builds valid SVG donut wedge paths and clamps menu inside chart bounds', () => {
    const path = buildSectorArcPath(120, 120, 40, 114, -112.5, -67.5);
    expect(path.startsWith('M ')).toBe(true);
    expect(path.endsWith('Z')).toBe(true);

    const clampedTL = clampRadialCenter(10, 10, 1000, 700);
    expect(clampedTL.x).toBeGreaterThanOrEqual(RADIAL_OUTER_R);
    expect(clampedTL.y).toBeGreaterThanOrEqual(RADIAL_OUTER_R);

    const clampedBR = clampRadialCenter(995, 695, 1000, 700);
    expect(clampedBR.x).toBeLessThanOrEqual(1000 - RADIAL_OUTER_R - 70);
    expect(clampedBR.y).toBeLessThanOrEqual(700 - RADIAL_OUTER_R - 30);
  });
});
