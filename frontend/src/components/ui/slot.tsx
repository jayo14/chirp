import * as React from 'react';

/** Render prop helper: `asChild` hands the styling to the single child element (Base UI `render`). */
export function asRender(asChild: boolean | undefined, children: React.ReactNode): { render?: React.ReactElement; children?: React.ReactNode } {
  if (asChild && React.isValidElement(children)) return { render: children };
  return { children };
}
