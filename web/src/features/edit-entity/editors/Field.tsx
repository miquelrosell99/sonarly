export { Field } from '../../../components/ui/kit/Field.js';

export function ReadOnlyValue({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-10 items-center rounded-input border border-outline bg-surface px-3 text-sm text-on-surface">
      {children}
    </div>
  );
}
