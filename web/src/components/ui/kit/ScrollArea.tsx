import { useCallback, useLayoutEffect, useState, type HTMLAttributes } from 'react';
import { cn } from '../../../lib/cn.js';
import './ScrollArea.css';

function findScrollParent(el: HTMLElement): HTMLElement | null {
  let candidate: HTMLElement | null = null;
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') {
      if (candidate === null) candidate = node;
      if (node.scrollHeight > node.clientHeight) return node;
    }
    node = node.parentElement;
  }
  return candidate;
}

export function useScrollParent<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [scrollParent, setScrollParent] = useState<HTMLElement | null>(null);
  const ref = useCallback((el: T | null) => setNode(el), []);

  useLayoutEffect(() => {
    setScrollParent(node ? findScrollParent(node) : null);
  }, [node]);

  return { ref, scrollParent };
}

export function ScrollArea({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('kit-scroll-area min-h-0', className)} {...props}>
      {children}
    </div>
  );
}
