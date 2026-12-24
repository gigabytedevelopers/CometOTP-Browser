// The countdown ring, as in CometOTP: an arc that shrinks as a code's period runs out, around the
// seconds left.
const SVG = 'http://www.w3.org/2000/svg';

export interface Ring {
  element: HTMLSpanElement;
  /** Shows `seconds` left of `period`, at `now` in seconds. Call it every second. */
  show(seconds: number, period: number, now: number): void;
}

/** A ring `size` pixels wide, its line `stroke` wide. Its colour is the text's around it. */
export function ring(size: number, stroke: number): Ring {
  const element = document.createElement('span');
  element.className = 'ring';
  element.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  const middle = size / 2;
  const radius = (size - stroke) / 2;
  const circle = (className: string) => {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('class', className);
    // From the top, the way the app draws it: against the clock.
    path.setAttribute('d', `M${middle} ${middle - radius}a${radius} ${radius} 0 1 0 0 ${2 * radius}a${radius} ${radius} 0 1 0 0 ${-2 * radius}`);
    path.setAttribute('pathLength', '1');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke-width', String(stroke));
    svg.append(path);
    return path;
  };
  circle('ring-track');
  const arc = circle('ring-arc');
  arc.style.strokeDasharray = '1 1';
  const label = document.createElement('span');
  label.className = 'ring-label';
  element.append(svg, label);

  let turn = '';
  return {
    element,
    show(seconds, period, now) {
      const offset = (left: number) => String(1 - Math.min(1, Math.max(0, left / period)));
      const left = period - (now % period);
      label.textContent = `${seconds}s`;
      // A new period starts full at once; within one, the arc glides to where it is in a second.
      const next = `${period}:${Math.floor(now / period)}`;
      if (next !== turn) {
        turn = next;
        arc.style.transition = 'none';
        arc.style.strokeDashoffset = offset(left);
        arc.getBoundingClientRect();
        arc.style.transition = '';
      }
      arc.style.strokeDashoffset = offset(left - 1);
    },
  };
}
