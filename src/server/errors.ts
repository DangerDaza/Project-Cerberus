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

/** Said to another device that points a saved key somewhere new. The key is typed again, or it stays where it was. */
export const KEY_AGAIN = "The address or the kind was changed, and a saved key is not sent anywhere new from another device. Type the key again and save. If the new one needs no key, add it as a new one and delete this one.";
