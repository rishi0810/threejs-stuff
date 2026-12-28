import * as THREE from 'three';

/**
 * Smooths the cut between two ways of animating the body (walking, jumping, climbing).
 * capture() remembers the pose on screen; apply() eases from it to whatever is posed now.
 */
export function createBlend(figure) {
  const joints = Object.values(figure.joints);
  const { pelvis } = figure.joints;
  const from = joints.map(() => new THREE.Quaternion());
  const position = new THREE.Vector3();
  let time = 1;
  let duration = 1;

  function capture(seconds) {
    joints.forEach((joint, i) => from[i].copy(joint.quaternion));
    position.copy(pelvis.position);
    time = 0;
    duration = seconds;
  }

  const target = new THREE.Quaternion();
  function apply(dt) {
    if (time >= duration) return;
    time += dt;
    const t = THREE.MathUtils.smoothstep(time, 0, duration);
    joints.forEach((joint, i) => {
      target.copy(joint.quaternion);
      joint.quaternion.copy(from[i]).slerp(target, t);
    });
    pelvis.position.lerpVectors(position, pelvis.position, t);
  }

  return { capture, apply };
}
