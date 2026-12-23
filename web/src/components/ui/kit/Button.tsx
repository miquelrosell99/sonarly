import { useEffect, useRef } from 'react';
import type { ReactNode, RefAttributes } from 'react';
import { Button as RACButton, type ButtonProps as RACButtonProps } from 'react-aria-components';
import type { VariantProps } from 'class-variance-authority';
import { cn } from '../../../lib/cn.js';
import { buttonVariants } from './buttonVariants.js';
import { Icon } from './Icon.js';

export interface ButtonProps
  extends Omit<RACButtonProps, 'className' | 'children' | 'onClick' | 'disabled'>,
    RefAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  className?: string;
  autoFocus?: boolean;
  children?: ReactNode;
}

export function Button({ className, variant, size, isPending = false, isDisabled = false, autoFocus = false, children, ...props }: ButtonProps) {
  const localRef = useRef<HTMLButtonElement | null>(null);
  const { ref: forwardedRef, ...rest } = props;

  useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    if (isPending) el.setAttribute('aria-busy', 'true');
    else el.removeAttribute('aria-busy');
  }, [isPending]);

  useEffect(() => {
    if (autoFocus) localRef.current?.focus();
  }, [autoFocus]);

  const setRefs = (el: HTMLButtonElement | null) => {
    localRef.current = el;
    if (typeof forwardedRef === 'function') forwardedRef(el);
    else if (forwardedRef) (forwardedRef as { current: HTMLButtonElement | null }).current = el;
  };

  return (
    <RACButton
      ref={setRefs}
      className={cn(buttonVariants({ variant, size }), className)}
      isPending={isPending}
      isDisabled={isDisabled || isPending}
      {...rest}
    >
      {isPending && <Icon name="loading" size={16} className="animate-spin motion-reduce:animate-none" />}
      {children}
    </RACButton>
  );
}
