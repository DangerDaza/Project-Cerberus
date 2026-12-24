// Errors that are the player's to read.

/** Something the player asked for that cannot be done, said in plain words. */
export class UserError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "UserError";
    this.status = status;
  }
}
