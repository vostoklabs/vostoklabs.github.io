const SVG_NS = 'http://www.w3.org/2000/svg';

/*
  A dimension line, the way a drawing shows a size: a line with an arrowhead at each end pointing
  out, a thin extension line at each end when the size is measured off an edge, and the size in
  words at its middle. Drawn in pixels into an SVG the caller owns, so it is the same weight at any
  zoom. The 3D view's size arrows and a flat plan's sizes both draw with it, so the two look the
  same; it wears the size arrows' classes (`.vl-size-arrows__*`, patterns.css).
*/

export type DimPoint = readonly [number, number];

export interface DimensionLineSpec {
  /** The two ends of the line, px. */
  a: DimPoint;
  b: DimPoint;
  /** An extension line at each end, from near the edge measured to just past the line, px. */
  ext?: readonly (readonly [DimPoint, DimPoint])[];
  /** The size in words: "48.9 mm". */
  label: string;
}

export interface DimensionLine {
  /** The group it draws in, the caller's to place in its SVG. */
  g: SVGGElement;
  /** Draw it, or hide it (null). */
  set(spec: DimensionLineSpec | null): void;
}

/** An arrowhead's length and half its width, px. */
const HEAD = 7;
const HEAD_HALF = 3;
const f = (n: number) => n.toFixed(1);

/** A dimension line drawn into `parent`. */
export function dimensionLine(parent: Element): DimensionLine {
  // Made one by one with appendChild: the plainest DOM calls, which every stand-in page has.
  const make = <K extends 'g' | 'line' | 'path' | 'text'>(tag: K, cls: string, into: Element): SVGElementTagNameMap[K] => {
    const node = document.createElementNS(SVG_NS, tag);
    node.setAttribute('class', cls);
    into.appendChild(node);
    return node;
  };
  const g = make('g', 'vl-size-arrows__dim vl-size-arrows__dim--off', parent);
  const ext = [make('line', 'vl-size-arrows__ext', g), make('line', 'vl-size-arrows__ext', g)] as const;
  const line = make('line', 'vl-size-arrows__line', g);
  const head = make('path', 'vl-size-arrows__head', g);
  const label = make('text', 'vl-size-arrows__label', g);

  const put = (node: Element, p: DimPoint, q: DimPoint) => {
    node.setAttribute('x1', f(p[0]));
    node.setAttribute('y1', f(p[1]));
    node.setAttribute('x2', f(q[0]));
    node.setAttribute('y2', f(q[1]));
  };

  return {
    g,
    set(spec) {
      g.setAttribute('class', spec ? 'vl-size-arrows__dim' : 'vl-size-arrows__dim vl-size-arrows__dim--off');
      if (!spec) return;
      const { a, b } = spec;
      ext.forEach((node, i) => {
        const pair = spec.ext?.[i];
        node.setAttribute('display', pair ? 'inline' : 'none');
        if (pair) put(node, pair[0], pair[1]);
      });
      put(line, a, b);
      // Both heads point out, to the ends.
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ux = (b[0] - a[0]) / len;
      const uy = (b[1] - a[1]) / len;
      const tip = (p: DimPoint, s: number) => {
        const bx = p[0] + s * ux * HEAD;
        const by = p[1] + s * uy * HEAD;
        return `M${f(p[0])} ${f(p[1])}L${f(bx - uy * HEAD_HALF)} ${f(by + ux * HEAD_HALF)}L${f(bx + uy * HEAD_HALF)} ${f(by - ux * HEAD_HALF)}Z`;
      };
      head.setAttribute('d', tip(a, 1) + tip(b, -1));
      label.setAttribute('x', f((a[0] + b[0]) / 2));
      label.setAttribute('y', f((a[1] + b[1]) / 2));
      if (label.textContent !== spec.label) label.textContent = spec.label;
    },
  };
}
