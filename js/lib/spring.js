/** A bouncy number: call `step` every frame, read `value`. */
export class Spring {
  constructor(value = 0, stiffness = 120, damping = 12) {
    Object.assign(this, { value, target: value, velocity: 0, stiffness, damping });
  }

  step(dt) {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }

  snap(value = this.target) {
    this.value = this.target = value;
    this.velocity = 0;
  }
}
