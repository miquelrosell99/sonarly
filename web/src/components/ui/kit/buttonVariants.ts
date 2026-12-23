import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-button px-5 text-sm font-semibold transition after:absolute after:left-1/2 after:top-1/2 after:h-12 after:w-12 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[pending]:cursor-progress [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground hover:brightness-95 active:scale-[0.97] active:brightness-90',
        primary:
          'bg-primary text-primary-foreground hover:brightness-95 active:scale-[0.97] active:brightness-90',
        danger:
          'bg-error-soft text-error hover:bg-error hover:text-on-error active:scale-[0.97] active:brightness-90',
        destructive:
          'bg-destructive text-destructive-foreground hover:brightness-95 active:scale-[0.97] active:brightness-90',
        outline:
          'text-primary hover:bg-surface-container-high active:scale-[0.97]',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/80 active:scale-[0.97]',
        ghost:
          'text-on-surface hover:bg-surface-container-high active:scale-[0.97] active:brightness-[0.95]',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 min-w-10',
        sm: 'h-8 min-w-8 px-3 text-xs',
        lg: 'h-12 min-w-12 px-8 text-base',
        icon: 'h-10 w-10 rounded-full p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);
