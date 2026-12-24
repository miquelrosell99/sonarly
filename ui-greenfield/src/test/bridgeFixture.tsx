import { useState } from 'react';
import { Badge } from '@/components/ui/kit/Badge';
import { Button } from '@/components/ui/kit/Button';
import { Card } from '@/components/ui/kit/Card';
import { Chip } from '@/components/ui/kit/Chip';
import { ConfirmationModal } from '@/components/ui/kit/ConfirmationModal';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { Modal } from '@/components/ui/kit/Modal';
import { SearchInput } from '@/components/ui/kit/SearchInput';
import { Select } from '@/components/ui/kit/Select';
import { Slider } from '@/components/ui/kit/Slider';
import { Switch } from '@/components/ui/kit/Switch';
import { TextField } from '@/components/ui/kit/TextField';
import { ToggleButton } from '@/components/ui/kit/ToggleButton';

export function BridgeFixture() {
  const [query, setQuery] = useState('');
  const [name, setName] = useState('Collector');
  const [checked, setChecked] = useState(true);
  const [quality, setQuality] = useState('flac');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [skeletonOn, setSkeletonOn] = useState(false);

  return (
    <main className="bridge-fixture catalog-page" style={{ padding: 'var(--spacing-6)' }}>
      <h1 className="page-title">Design bridge fixture</h1>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--spacing-3)', alignItems: 'center' }}>
        <span data-fix="btn-primary"><Button variant="primary" onPress={() => {}}>Save changes</Button></span>
        <span data-fix="btn-outline"><Button variant="outline" onPress={() => {}}>Cancel</Button></span>
        <span data-fix="btn-default"><Button variant="default">Tonal default</Button></span>
        <span data-fix="btn-ghost"><Button variant="ghost">Ghost action</Button></span>
        <span data-fix="btn-danger"><Button variant="danger">Delete item</Button></span>
        <span data-fix="btn-disabled"><Button variant="default" isDisabled>Disabled</Button></span>
        <span data-fix="btn-loading"><Button variant="primary" isLoading>Saving</Button></span>
        <ToggleButton variant="ghost" isSelected>Selected</ToggleButton>
      </div>
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-4)' }}>
          <TextField label="Collector name" value={name} onChange={setName} description="Shown on your public playlists" />
          <SearchInput label="Fixture search" value={query} onChange={setQuery} />
          <Switch label="Enable option" isSelected={checked} onChange={setChecked} />
          <Slider label="Fixture volume" value={60} onChange={() => {}} />
          <Chip isSelected={true} onChange={() => {}}>Selected chip</Chip>
          <Badge tone="success">Ready</Badge>
        </div>
      </Card>

      <Card>
        <Button variant="outline" onPress={() => setSkeletonOn((s) => !s)}>
          {skeletonOn ? 'Hide skeleton' : 'Show skeleton'}
        </Button>
        {skeletonOn ? <div data-fix="skeleton-box"><DelayedSkeleton loading variant="rows" count={3} delayMs={300} /></div> : null}
      </Card>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--spacing-2)' }}>
        <Button variant="primary" onPress={() => setModalOpen(true)}>Open dialog</Button>
        <Button variant="danger" onPress={() => setConfirmOpen(true)}>Open confirmation</Button>
      </div>

      <Modal
        isOpen={modalOpen}
        onOpenChange={setModalOpen}
        title="Fixture dialog"
        footer={(
          <>
            <Button variant="outline" onPress={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onPress={() => setModalOpen(false)}>Save</Button>
          </>
        )}
      >
        <p style={{ margin: 0 }}>Dialog body rides surface and level-3 elevation tokens.</p>
        <TextField label="Dialog field" value="" onChange={() => {}} />
        <Select
          label="Nested picker"
          value={quality}
          onChange={setQuality}
          options={[
            { id: 'flac', label: 'Lossless FLAC' },
            { id: 'aac', label: 'AAC 256 kbps' },
          ]}
        />
      </Modal>

      <ConfirmationModal
        isOpen={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete sample item"
        description="This action cannot be undone."
        confirmLabel="Delete item"
        isDestructive
        onConfirm={() => {}}
      />
    </main>
  );
}
