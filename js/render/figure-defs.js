// Shared numbers for the 3D people: the skeleton (its bones and where their joints sit in the
// rest pose), the colour slots every vertex takes its colour from, and the layout of the pose
// texture the vertex shader reads (one row per person: bone matrices, then the palette).
//
// The rest pose: standing, arms hanging, facing +z, feet on y = 0, height 1 (about 1.78 m).
// The person's right side is -x. Geometry is authored in this pose and bound to bones.

export const B = {
  PELVIS: 0, SPINE: 1, CHEST: 2, NECK: 3, HEAD: 4, JAW: 5, EYES: 6,
  R_UA: 7, R_FA: 8, R_HAND: 9, L_UA: 10, L_FA: 11, L_HAND: 12,
  R_TH: 13, R_SH: 14, R_FOOT: 15, L_TH: 16, L_SH: 17, L_FOOT: 18,
  BUST: 19, HOOD: 20,
};
export const NB = 21;

// Joint positions in the rest pose (x, y, z per bone, metres).
export const REST = new Float32Array([
  0, 0.94, 0,          // PELVIS: between the hip joints
  0, 1.02, -0.01,      // SPINE: the small of the back
  0, 1.22, -0.01,      // CHEST
  0, 1.50, -0.02,      // NECK
  0, 1.59, 0,          // HEAD
  0, 1.635, 0,         // JAW: its hinge
  0, 1.675, 0.085,     // EYES: blink by squashing them
  -0.185, 1.44, -0.01, -0.185, 1.15, -0.01, -0.185, 0.83, -0.01, // right shoulder, elbow, grip point
  0.185, 1.44, -0.01, 0.185, 1.15, -0.01, 0.185, 0.83, -0.01,    // left
  -0.09, 0.94, 0, -0.09, 0.50, 0, -0.09, 0.08, 0,                // right hip, knee, ankle
  0.09, 0.94, 0, 0.09, 0.50, 0, 0.09, 0.08, 0,                   // left
  0, 1.33, 0.07,       // BUST
  0, 1.50, -0.06,      // HOOD: bunched on the upper back
]);

// Segment lengths. The hand's origin (where a gun's grip sits) is WRIST below the wrist.
export const LEN = { UA: 0.29, FA: 0.25, TH: 0.44, SH: 0.42, WRIST: 0.07 };

// Colour slots: each vertex names one, each person fills them in (figure-look.js).
export const S = {
  SKIN: 0, LIP: 1, EYE: 2, IRIS: 3, BROW: 4, SCALP: 5, JAW: 6, MOUTH: 7, HAIR: 8,
  TOP: 9, INNER: 10, COLLAR: 11, BADGE: 12, TIE: 13, HOOD: 14,
  SLEEVE: 15, SLEEVE_HEM: 16, ARM_UP: 17, ARM_LO: 18, CUFF: 19,
  BELT: 20, BOTTOM: 21, THIGH: 22, THIGH_LO: 23, SHIN: 24, SHOE: 25, SOLE: 26,
  ST_UA1: 27, ST_UA2: 28, ST_FA: 29, ST_TH1: 30, ST_TH2: 31, ST_SH: 32,
  HAT: 33, HATBAND: 34, VISOR: 35, HATBADGE: 36, GLASS: 37, FRAME: 38, SKIRT: 39,
};
export const NS = 40;

// Pose texture: a row per person, 3 texels (a 3x4 matrix) per bone, then a texel per slot.
export const PAL0 = NB * 3;
export const TEX_W = 128;
