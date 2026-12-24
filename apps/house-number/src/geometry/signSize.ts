import { plateSizeFor, roomFor } from './outlines';
import { SCREW_HOLE_ROOM_MM, type SignParams } from '../types';

/**
 * The plate a sign gets, for the build and for its picture on a design card.
 *
 * Sized from the text, unless a size was typed. That one wins, but never below what the text
 * needs: it may eat the margin, down to 1 mm, and never the frame or the panel, since the text has
 * to stand on one level. `needW` is the width the text and its whole margin ask for at this
 * height; what the plate has beyond it is the room Align moves the text in.
 */
export function signSize(
  box: { minX: number; maxX: number; minY: number; maxY: number },
  p: SignParams,
): { width: number; height: number; needW: number } {
  const plate = p.shape !== 'none';
  // The frame and the panel stand inside the outline, so they cost the plate exactly what they take.
  const borders = plate ? (p.frameOn ? p.frameWidth : 0) + (p.panelOn ? p.panelInset : 0) : 0;
  const clearance = p.padding + borders;
  /*
   * Screw holes need room of their own, or they land under the text — but a FIXED strip,
   * deliberately not one that tracks anything the user can drag.
   *
   * Making the allowance follow the *inset* was self-defeating: the plate grew by exactly as
   * much as the inset moved the hole, so the hole stayed pinned 4.5 mm from the text at
   * every inset from 5 mm to 60 mm and the control did nothing at all. Making it follow the
   * *diameter* was the same mistake wearing a different hat, and visible: dragging the screw
   * size from 2 mm to 8 mm grew the sign by 30 mm. And the strip was added to the HEIGHT as
   * well the moment four holes were switched on, so a toggle about where the fixings go
   * silently resized the plate. None of that is the plate's business — it is sized from the
   * text. `nudgeClear` and `pullInside` are what keep a hole off the glyphs and inside the
   * outline, and they work at any diameter.
   */
  const holeRoom = p.mount === 'screws' && plate ? SCREW_HOLE_ROOM_MM : 0;
  const autoW = plateSizeFor(box, clearance + holeRoom, p.shape, p.cornerRadius).width;
  const autoH = plateSizeFor(box, clearance, p.shape, p.cornerRadius).height;
  if (!plate || (p.plateWidth <= 0 && p.plateHeight <= 0)) return { width: autoW, height: autoH, needW: autoW };

  const fit = (room: number, w: number, h: number) => roomFor(box, room, p.shape, p.cornerRadius, w, h);
  const { width, height } = fit(borders + 1, p.plateWidth || autoW, p.plateHeight || autoH);
  // A height of its own moves a pill's caps, so there the width is asked for again.
  return { width, height, needW: p.plateHeight > 0 ? fit(clearance + holeRoom, 0, height).width : autoW };
}
