// A few secrets for who looks closely: none is about anybody, only about numbers and keys.

/** What a version of a special version number says when it comes in, if anything. */
const VERSION_NOTES: Record<number, string> = {
  42: 'a very meaningful number',
  100: 'a hundredth version!',
  404: 'version not found… just kidding, here it is',
  1000: 'a thousandth version: legendary!',
}

/** The note a version deserves by its version number, read at the end of its name ('modelHero v042'). */
export function versionNote(name: string): string | undefined {
  const number = Number(/v(\d+)$/.exec(name)?.[1])
  return VERSION_NOTES[number]
}

/** The keys of the secret code, in order. */
export const SECRET_CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']

/** Whether the latest keys pressed end with the secret code. */
export const isSecret = (keys: string[]) => SECRET_CODE.every((key, nth) => keys[keys.length - SECRET_CODE.length + nth]?.toLowerCase() === key.toLowerCase())
