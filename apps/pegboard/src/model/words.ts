// What the screen and the worker say to each other about a model, in one place both can import
// without carrying the other's code.

/** The sample's key: the stage shows it until a file is brought in. */
export const SAMPLE = '';
/** What a build says when the file it names is not in the worker (a restarted worker): the screen
 *  sends the file again and builds once more. */
export const MODEL_MISSING = 'The model is not loaded.';
