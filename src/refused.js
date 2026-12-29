/** An action that isn't allowed right now. The message is shown to the player. Games can throw any error with `refused: true`. */
export class Refused extends Error { refused = true; }
