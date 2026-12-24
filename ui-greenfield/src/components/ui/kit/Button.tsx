import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Button.css';

const buttonVariants = cva('kit-btn', {
  variants: {
    variant: {
      primary: 'kit-btn--primary',
      default: 'kit-btn--default',
      outline: 'kit-btn--outline',
      ghost: 'kit-btn--ghost',
      danger: 'kit-btn--danger',
    },
    size: {
      sm: 'kit-btn--sm',
      md: 'kit-btn--md',
      lg: 'kit-btn--lg',
      icon: 'kit-btn--icon',
    },
  },
  defaultVariants: { variant: 'default', size: 'md' },
});

export type ButtonProps = Omit<AriaButtonProps, 'className' | 'children'> & VariantProps<typeof buttonVariants> & {
  className?: string;
  children?: ReactNode;
  isLoading?: boolean;
  fullWidth?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export function ButtonSpinner() {
  return <span className="kit-btn__spinner" aria-hidden="true" />;
}

export function Button({
  className, variant, size, isLoading = false, isDisabled, children, fullWidth = false, ref: forwardedRef, ...props
}: ButtonProps) {
  const nodeRef = useRef<HTMLButtonElement | null>(null);

  // RAC Button's isPending handles press blocking and focus retention, but filters
  // aria-busy out of filterDOMProps; reflect the busy state attribute explicitly.
  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    if (isLoading) node.setAttribute('aria-busy', 'true');
    else node.removeAttribute('aria-busy');
  }, [isLoading]);

  const setRef = (node: HTMLButtonElement | null) => {
    nodeRef.current = node;
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef && typeof forwardedRef === 'object') (forwardedRef as { current: HTMLButtonElement | null }).current = node;
  };

  return (
    <AriaButton
      ref={setRef}
      className={cn(buttonVariants({ variant, size }), fullWidth && 'kit-btn--full', className)}
      isDisabled={isDisabled}
      isPending={isLoading}
      {...props}
    >
      {isLoading ? <ButtonSpinner /> : null}
      {children}
    </AriaButton>
  );
}
