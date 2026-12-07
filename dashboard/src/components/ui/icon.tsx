'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface IconProps extends React.HTMLAttributes<HTMLSpanElement> {
  name: string;
  size?: number | string;
  weight?: 100 | 200 | 300 | 400 | 500 | 600 | 700;
  fill?: 0 | 1;
  grade?: -50 | 0 | 50 | 100 | 150 | 200;
  opticalSize?: 20 | 24 | 40 | 48;
}

export function Icon({
  name,
  className,
  size = 24,
  weight = 400,
  fill = 0,
  grade = 0,
  opticalSize = 24,
  ...props
}: IconProps) {
  return (
    <span
      className={cn(
        'material-symbols-rounded inline-flex items-center justify-center',
        className
      )}
      style={{
        fontSize: typeof size === 'number' ? `${size}px` : size,
        fontVariationSettings: `'FILL' ${fill}, 'wght' ${weight}, 'GRAD' ${grade}, 'opsz' ${opticalSize}`,
      }}
      {...props}
    >
      {name}
    </span>
  );
}