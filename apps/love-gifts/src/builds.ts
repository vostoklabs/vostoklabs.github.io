// The builds on the page's side: what the worker made of each bag of values is kept while it is
// on the stage, so a letter typed in a list of forty names builds one keychain, not forty.
import type { Answer, Built, Request } from './engine';
import type { Values } from './gift';

type One = Pick<Built, 'surfaces' | 'props'> & { set: Built['sets'][number] };
type Ask = Omit<Extract<Request, { kind: 'build' }>, 'kind' | 'values'>;

/** With Add more names each bag has its own name, and does not depend on the list it came from. */
const bagKey = (ask: Ask, v: Values) => JSON.stringify([ask.gift, ask.fonts, 'many' in v ? { ...v, names: '', many: true } : v]);

export function builds(call: (r: Request) => Promise<Answer>): (ask: Ask, values: Values[]) => Promise<Built> {
  let kept = new Map<string, One>();
  return async (ask, values) => {
    const keys = values.map((v) => bagKey(ask, v));
    const now = new Map<string, One>();
    const wanted = new Map<string, Values>();
    keys.forEach((key, i) => {
      const had = kept.get(key);
      if (had) now.set(key, had);
      else wanted.set(key, values[i]!);
    });
    if (wanted.size) {
      const b = (await call({ kind: 'build', ...ask, values: [...wanted.values()] })) as Built;
      let s = 0;
      let p = 0;
      [...wanted.keys()].forEach((key, i) => {
        const set = b.sets[i]!;
        const bodies = set.pieces.reduce((n, x) => n + x.bodies.length, 0);
        now.set(key, { set, surfaces: b.surfaces.slice(s, (s += bodies)), props: b.props.slice(p, (p += set.props.length)) });
      });
    }
    kept = now;
    const all = keys.map((key) => now.get(key)!);
    return { kind: 'built', sets: all.map((o) => o.set), surfaces: all.flatMap((o) => o.surfaces), props: all.flatMap((o) => o.props) };
  };
}
