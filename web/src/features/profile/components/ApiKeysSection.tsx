import { useState } from 'react';
import { notify } from '../../../contexts/NotificationContext.js';
import { formatDateShortMonth } from '../../../lib/formatDate.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { Label } from '../../../components/ui/kit/Label.js';
import { ConfirmationModal } from '../../../components/ui/kit/ConfirmationModal.js';
import {
  useApiKeys,
  useCreateApiKey,
  useRevokeApiKey,
  type ApiKeyCreated,
  type ApiKeySummary,
} from '../hooks/useApiKeys.js';

export function ApiKeysSection() {
  const { data: keys, isLoading, isError, error } = useApiKeys();
  const createMutation = useCreateApiKey();
  const revokeMutation = useRevokeApiKey();

  const [name, setName] = useState('');
  const [createdKey, setCreatedKey] = useState<ApiKeyCreated | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ApiKeySummary | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Enter a name for the API key.');
      return;
    }
    try {
      const created = await createMutation.mutateAsync(trimmed);
      setCreatedKey(created);
      setCopied(false);
      setName('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create API key');
    }
  };

  const handleCopy = async () => {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey.apiKey);
      setCopied(true);
      notify('API key copied to clipboard.', 'success');
    } catch {
      notify('Could not copy to clipboard. Select the key text and copy it manually.', 'error');
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget || revokeMutation.isPending) return;
    setFormError(null);
    try {
      await revokeMutation.mutateAsync(revokeTarget.id);
      setRevokeTarget(null);
      notify('API key revoked.', 'success');
    } catch (err) {
      setRevokeTarget(null);
      setFormError(err instanceof Error ? err.message : 'Failed to revoke API key');
    }
  };

  return (
    <div className="@container space-y-6">
      <form onSubmit={handleCreate} className="flex flex-col gap-3 @md:flex-row @md:items-end">
        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="api-key-name" className="text-on-surface">Key name</Label>
          <Input
            id="api-key-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFormError(null);
            }}
            placeholder="e.g. Feishin on laptop"
            maxLength={100}
            disabled={createMutation.isPending}
            className="h-12"
          />
        </div>
        <Button type="submit" isPending={createMutation.isPending} className="shrink-0">
          Create API key
        </Button>
      </form>

      {formError && <p className="text-sm text-error" role="alert">{formError}</p>}

      {createdKey && (
        <div className="space-y-3 rounded-card border border-primary bg-surface-container p-4">
          <div>
            <h3 className="text-sm font-semibold text-on-surface">Save “{createdKey.name}” now</h3>
            <p className="mt-1 text-xs text-on-surface-variant">
              Copy this token now — for your security it will not be shown again. Only its hash is stored.
            </p>
          </div>
          <code className="block select-all break-all rounded-item bg-surface p-3 font-mono text-sm text-on-surface">
            {createdKey.apiKey}
          </code>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="ghost" onPress={() => void handleCopy()}>
              {copied ? 'Copied' : 'Copy key'}
            </Button>
            <Button type="button" variant="ghost" onPress={() => setCreatedKey(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-medium text-on-surface">Your API keys</h3>
        {isLoading && <p className="text-sm text-on-surface-variant" role="status">Loading API keys…</p>}
        {isError && (
          <p className="text-sm text-error" role="alert">
            {error instanceof Error ? error.message : 'Failed to load API keys'}
          </p>
        )}
        {!isLoading && !isError && keys && keys.length === 0 && (
          <p className="text-sm text-on-surface-variant">
            No API keys yet. Create one to connect apps that use X-API-Key authentication.
          </p>
        )}
        {keys && keys.length > 0 && (
          <ul className="space-y-3">
            {keys.map((key) => {
              const displayName = key.name || 'Unnamed key';
              return (
                <li
                  key={key.id}
                  className="flex flex-col gap-3 rounded-card border border-outline bg-background p-4 @md:flex-row @md:items-center @md:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-on-surface">{displayName}</p>
                    <p className="mt-1 text-xs text-on-surface-variant">
                      Created {formatDateShortMonth(key.createdAt)} · Last used{' '}
                      {key.lastUsedAt ? formatDateShortMonth(key.lastUsedAt) : 'Never'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="danger"
                    onPress={() => setRevokeTarget(key)}
                    aria-label={`Revoke ${displayName}`}
                    className="self-start @md:self-auto"
                  >
                    Revoke
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmationModal
        
        
        title="Revoke API key?"
        message={
          revokeTarget
            ? `Clients using “${revokeTarget.name || 'Unnamed key'}” will lose access immediately. This cannot be undone.`
            : ''
        }
        confirmLabel="Revoke"
        danger
        onConfirm={() => void handleConfirmRevoke()} isOpen={revokeTarget !== null} onOpenChange={(nextOpen) => { if (!nextOpen) { (() => setRevokeTarget(null))(); } }} />
    </div>
  );
}
