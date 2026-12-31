import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-full text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-white text-black hover:bg-[#E5E5EA]',
        black: 'bg-white text-black hover:bg-[#E5E5EA]',
        dark: 'bg-white/[0.05] text-white hover:bg-[#2C2C2E]',
        light: 'bg-white text-black hover:bg-[#E5E5EA]',
        destructive: 'bg-[#FF453A] text-white hover:bg-[#FF453A]/90',
        outline:
          'border border-white/[0.10] bg-transparent text-white hover:bg-white/[0.06]',
        secondary: 'bg-white/[0.05] text-white hover:bg-[#2C2C2E]',
        ghost: 'text-white/60 hover:bg-white/[0.06] hover:text-white',
        link: 'text-white underline-offset-4 hover:underline',
        adam_dark: 'text-white/60 hover:bg-white/[0.06] hover:text-white',
        adam_dark_collapsed: 'text-white/60 hover:bg-white/[0.06] hover:text-white',
        adam_dark_collapsed_avatar: 'rounded-full text-white/60 hover:bg-white/[0.06] hover:text-white',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-full px-3 text-[12px]',
        lg: 'h-10 rounded-full px-6',
        xl: 'h-12 rounded-full px-8 text-[15px]',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
