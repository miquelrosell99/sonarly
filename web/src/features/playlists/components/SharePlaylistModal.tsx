import { Dialog } from '../../../components/ui/kit/Dialog.js';
import { ConfirmationModal } from '../../../components/ui/kit/ConfirmationModal.js';
import type { PlaylistDetail } from '../../../hooks/usePlaylist.js';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '../../../components/ui/kit/Tabs.js';
import { Icon } from '../../../components/ui/kit/Icon.js';
import type { ShareTab } from './share-playlist-modal/types.js';
import { MembersPanel } from './share-playlist-modal/MembersPanel.js';
import { LinksPanel } from './share-playlist-modal/LinksPanel.js';
import { useSharePlaylist } from './share-playlist-modal/useSharePlaylist.js';
import { SHARE_TABS } from './share-playlist-modal/types.js';

export function SharePlaylistModal({
  open,
  onClose,
  playlist,
}: {
  open: boolean;
  onClose: () => void;
  playlist: PlaylistDetail;
}) {
  const share = useSharePlaylist(open, playlist);

  return (
    <Dialog   title={`Share "${playlist.name}"`} className="max-w-xl" isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (onClose)(); } }} >
      <Tabs
        selectedKey={share.activeTab}
        onSelectionChange={(key) => share.setActiveTab(key as ShareTab)}
      >
        <TabList
          aria-label="Playlist sharing"
          className="mb-5 gap-1 rounded-full border border-outline bg-background/60 p-1"
        >
          {SHARE_TABS.map((tab) => (
            <Tab key={tab.key} id={tab.key}>
              <Icon name={tab.icon} size={16} />
              {tab.label}
            </Tab>
          ))}
        </TabList>
        <TabPanels className="pt-0">
          <TabPanel id={share.activeTab} className="outline-none">
            {share.activeTab === 'members' ? (
              <MembersPanel
                shares={share.shares}
                isPublic={share.isPublic}
                busy={share.busy}
                addOpen={share.addOpen}
                selectedUser={share.selectedUser}
                newRole={share.newRole}
                resetKey={share.resetKey}
                onTogglePublic={(next) => void share.handleTogglePublic(next)}
                onRoleChange={(entry, canEdit) => void share.handleRoleChange(entry, canEdit)}
                onRemove={(entry) => share.setConfirmRemoveShare(entry)}
                onOpenAdd={() => share.setAddOpen(true)}
                onCancelAdd={share.cancelAdd}
                onSelectUser={share.setSelectedUser}
                onNewRoleChange={share.setNewRole}
                onAdd={() => void share.handleAddShare()}
              />
            ) : (
              <LinksPanel
                shareUrl={share.shareUrl}
                shareDownload={playlist.shareDownload}
                busy={share.busy}
                copied={share.copied}
                onCopy={() => void share.handleCopy()}
                onToggleDownload={(next) => void share.handleToggleDownload(next)}
                onGenerate={() => void share.handleGenerateLink()}
                onRevoke={() => share.setConfirmRevokeLink(true)}
              />
            )}
          </TabPanel>
        </TabPanels>
      </Tabs>

      <ConfirmationModal
        
        
        title="Remove member"
        message={`Remove ${share.confirmRemoveShare?.username}'s access to this playlist?`}
        confirmLabel="Remove"
        danger
        onConfirm={() => {
          const entry = share.confirmRemoveShare;
          share.setConfirmRemoveShare(null);
          if (entry) void share.handleRemoveShare(entry);
        }} isOpen={share.confirmRemoveShare !== null} onOpenChange={(nextOpen) => { if (!nextOpen) { (() => share.setConfirmRemoveShare(null))(); } }} />
      <ConfirmationModal
        
        
        title="Revoke share link"
        message="Revoke this share link? Everyone using it will lose access."
        confirmLabel="Revoke"
        danger
        onConfirm={() => {
          share.setConfirmRevokeLink(false);
          void share.handleRevokeLink();
        }} isOpen={share.confirmRevokeLink} onOpenChange={(nextOpen) => { if (!nextOpen) { (() => share.setConfirmRevokeLink(false))(); } }} />
    </Dialog>
  );
}
