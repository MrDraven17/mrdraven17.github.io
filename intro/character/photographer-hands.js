import {carryHand} from './carry-hand.js';
// Wrist positions in DSLR space (metres). The two direction vectors are the
// finger axis and the back of the hand. Rows are thumb, index, middle, ring,
// little. Each row gives local XYZ radians at the three VRM phalanges.
export const cameraHands = [
  {
    wrist: [-0.133,0.033,-0.01416],
    fingers: [0.32013,0.65488,0.68458],
    dorsal: [-0.94654,0.25138,0.20216],
    joints: [
      [-0.4685,0.4719,-0.0698,0.0,-0.9195,-0.8939,0.0,-0.4833,-0.4699],
      [0.1591,-0.5141,0.06,0.0,0.0,-1.1785,0.0,0.0,-0.9645],
      [-0.16,-0.32,-0.435,0.0,0.0,-0.7549,0.0,0.0,-0.5297],
      [-0.16,-0.32,-0.6697,0.0,0.0,-0.896,0.0,0.0,-0.5764],
      [-0.16,-0.1077,-0.7921,0.0,0.0,-0.9854,0.0,0.0,-0.6256]
    ]
  },
  {
    wrist: [0.07367,-0.02844,0.04758],
    fingers: [-0.91889,0.20384,0.33778],
    dorsal: [-0.15486,-0.97382,0.16639],
    joints: [
      [-0.3376,0.1546,0.4001,0.0,0.6176,0.6004,0.0,0.6787,0.6599],
      [-0.0141,-0.0108,0.2488,0.0,0.0,0.2558,0.0,0.0,0.4293],
      [-0.0308,0.2235,0.2118,0.0,0.0,0.5436,0.0,0.0,0.5265],
      [-0.137,0.0693,0.2923,0.0,0.0,0.7806,0.0,0.0,0.5245],
      [-0.1305,-0.1229,0.1294,0.0,0.0,1.0138,0.0,0.0,0.6373]
    ]
  }
];

// Local rotations of the right index from the top of the button to its 1.6 mm stop.
const shutterCurl = [[-.02156,-.02865,-.01573],[0,0,-.00810],[0,0,-.00091]];
const relaxedCurl = [.19, .28, .36, .45, .51];
const openCurl = [.09, .09, .14, .18, .23];

export function articulateFingers(limb, index, approach, hold, gaitPulse, shutter = 0, regrip = 1) {
  const side = limb.side;
  const grasp = cameraHands[index].joints;
  for (let digit = 0; digit < limb.digits.length; digit++) {
    const thumb = digit === 0;
    const shutterPose = grasp[digit];
    const carryPose = index === 0 ? carryHand.joints[digit] : shutterPose;
    const jointTarget = k => carryPose[k] + (shutterPose[k] - carryPose[k]) * regrip;
    // The palm opens before it reaches the prop. The three grip fingers close first.
    const delay = thumb ? .19 : digit === 1 ? .28 : (4 - digit) * .045;
    const u = Math.min(1, Math.max(0, (hold - delay) / (1 - delay)));
    const closed = u * u * (3 - 2 * u);
    const relaxed = relaxedCurl[digit] + (thumb ? 0 : gaitPulse * .045);
    const bend = relaxed + (openCurl[digit] - relaxed) * approach;
    for (let joint = 0; joint < limb.digits[digit].length; joint++) {
      const j = joint * 3;
      const restX = thumb && joint === 0 ? -.17 : 0;
      const restY = thumb ? side * (joint === 0 ? .22 : .05)
        : (joint === 0 ? side * (digit - 2.4) * .026 : 0);
      const restZ = side * bend * (joint === 0 ? .83 : joint === 1 ? 1 : .65);
      const press = index === 0 && digit === 1 ? shutter : 0;
      limb.digits[digit][joint].rotation.set(
        restX + (jointTarget(j) - restX) * closed + press * shutterCurl[joint][0],
        restY + (jointTarget(j+1) - restY) * closed + press * shutterCurl[joint][1],
        restZ + (jointTarget(j+2) - restZ) * closed + press * shutterCurl[joint][2]
      );
    }
  }
}

