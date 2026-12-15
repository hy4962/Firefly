export class Problem extends Error {
  constructor(status, code, wait) {
    super(code);
    this.status = status;
    this.wait = wait;
  }
}
